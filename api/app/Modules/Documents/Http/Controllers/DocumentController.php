<?php

namespace App\Modules\Documents\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Documents\Http\Requests\StoreDocumentRequest;
use App\Modules\Documents\Http\Resources\DocumentResource;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Support\DocumentStore;
use App\Modules\Identity\Support\RoleAccess;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\ServiceUsers\Support\ResuscitationRecord;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

class DocumentController extends Controller
{
    private const VIEWABLE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

    public function index(Request $request, ServiceUser $serviceUser)
    {
        abort_unless(
            $request->user()->isPlatformAdmin() || $request->user()->tenant_id === $serviceUser->tenant_id,
            403
        );

        return DocumentResource::collection(
            $serviceUser->documents()->with('uploadedBy')->orderByDesc('created_at')->get()
        );
    }

    public function store(StoreDocumentRequest $request, ServiceUser $serviceUser)
    {
        $document = DB::transaction(function () use ($request, $serviceUser) {
            $document = DocumentStore::forServiceUser(
                $serviceUser,
                $request->file('file'),
                $request->user(),
                $request->safe()->only(['category', 'expiry_date', 'visible_to_family']),
            );
            ResuscitationRecord::linkIfMissing($serviceUser, $document);

            return $document;
        });

        return new DocumentResource($document->load('uploadedBy'));
    }

    public function download(Request $request, Document $document)
    {
        self::assertCanAccess($request->user(), $document);

        abort_unless(Storage::disk('local')->exists($document->path), 404);

        return Storage::disk('local')->download($document->path, $document->original_filename);
    }

    /**
     * Opens the file in the browser instead of saving it. Only for types a
     * browser shows safely, going by what the file really is rather than
     * what it was uploaded as: anything else has to be downloaded.
     */
    public function view(Request $request, Document $document)
    {
        self::assertCanAccess($request->user(), $document);

        $disk = Storage::disk('local');
        abort_unless($disk->exists($document->path), 404);

        $type = $disk->mimeType($document->path);
        abort_unless(in_array($type, self::VIEWABLE_TYPES, true), 415, 'This file can\'t be shown in the browser. Download it instead.');

        return $disk->response($document->path, $document->original_filename, [
            'Content-Type' => $type,
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    public function destroy(Request $request, Document $document)
    {
        self::assertCanAccess($request->user(), $document);

        if (ResuscitationRecord::isInUse($document)) {
            throw ValidationException::withMessages([
                'document' => 'This form supports the DNACPR decision now in place. Upload a replacement in Medical History first.',
            ]);
        }

        Storage::disk('local')->delete($document->path);
        $document->delete();

        return response()->noContent();
    }

    /**
     * Every kind of document downloads and deletes through this controller,
     * so who may touch one depends on what it belongs to: the same access as
     * the page it was uploaded on. A training certificate is also open to
     * the person it certifies.
     */
    public static function assertCanAccess(User $user, Document $document): void
    {
        abort_unless($user->ownsTenant($document->tenant_id), 403);

        $roles = match ($document->documentable_type) {
            'service_user' => RoleAccess::SERVICE_USERS,
            'safeguarding_case' => RoleAccess::SAFEGUARDING,
            'staff_profile' => RoleAccess::STAFF_RECORDS,
            'training_record' => RoleAccess::TRAINING_MANAGEMENT,
            'compliance_requirement' => RoleAccess::RECRUITMENT_COMPLIANCE,
            default => RoleAccess::ADMINISTRATION,
        };

        $ownCertificate = $document->documentable_type === 'training_record'
            && $document->documentable?->user_id === $user->id;

        abort_unless($ownCertificate || $user->hasAnyRole($roles), 403);
    }
}
