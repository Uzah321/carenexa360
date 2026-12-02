<?php

namespace App\Modules\Documents\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Documents\Http\Requests\StoreDocumentRequest;
use App\Modules\Documents\Http\Resources\DocumentResource;
use App\Modules\Documents\Models\Document;
use App\Modules\Identity\Support\RoleAccess;
use App\Modules\ServiceUsers\Models\ServiceUser;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class DocumentController extends Controller
{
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
        $file = $request->file('file');
        $storedName = Str::uuid()->toString().'.'.$file->getClientOriginalExtension();
        $path = $file->storeAs("documents/{$serviceUser->tenant_id}/{$serviceUser->id}", $storedName, 'local');

        $document = $serviceUser->documents()->create([
            'tenant_id' => $serviceUser->tenant_id,
            'category' => $request->validated('category'),
            'original_filename' => $file->getClientOriginalName(),
            'path' => $path,
            'mime_type' => $file->getClientMimeType(),
            'size' => $file->getSize(),
            'version' => 1,
            'uploaded_by' => $request->user()->id,
            'expiry_date' => $request->validated('expiry_date'),
            'visible_to_family' => $request->validated('visible_to_family', false),
        ]);

        return new DocumentResource($document->load('uploadedBy'));
    }

    public function download(Request $request, Document $document)
    {
        self::assertCanAccess($request->user(), $document);

        abort_unless(Storage::disk('local')->exists($document->path), 404);

        return Storage::disk('local')->download($document->path, $document->original_filename);
    }

    public function destroy(Request $request, Document $document)
    {
        self::assertCanAccess($request->user(), $document);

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
