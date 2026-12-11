<?php

namespace App\Modules\CareNotes\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\CareNotes\Http\Requests\StoreCareNoteRequest;
use App\Modules\CareNotes\Http\Resources\CareNoteResource;
use App\Modules\CareNotes\Models\CareNote;
use App\Modules\Identity\Support\RoleAccess;
use App\Modules\ServiceUsers\Models\ServiceUser;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class CareNoteController extends Controller
{
    public function index(Request $request, ServiceUser $serviceUser)
    {
        abort_unless($request->user()->ownsTenant($serviceUser->tenant_id), 403);

        return CareNoteResource::collection(
            $serviceUser->careNotes()->with('author')->orderByDesc('created_at')->get()
        );
    }

    public function store(StoreCareNoteRequest $request, ServiceUser $serviceUser)
    {
        $file = $request->file('audio');
        $path = null;

        if ($file) {
            $storedName = Str::uuid()->toString().'.'.($file->getClientOriginalExtension() ?: 'webm');
            $path = $file->storeAs("care-notes/{$serviceUser->tenant_id}/{$serviceUser->id}", $storedName, 'local');
        }

        $careNote = $serviceUser->careNotes()->create([
            'tenant_id' => $serviceUser->tenant_id,
            'visit_id' => $request->validated('visit_id'),
            'author_id' => $request->user()->id,
            'category' => $request->validated('category'),
            'caption' => $request->validated('caption'),
            'body' => $request->validated('body'),
            'audio_path' => $path,
            'mime_type' => $file?->getClientMimeType(),
            'size' => $file?->getSize() ?? 0,
            'duration_seconds' => $file ? $request->validated('duration_seconds') : null,
        ]);

        return new CareNoteResource($careNote->load('author'));
    }

    /**
     * Streamed inline (not force-downloaded) so the frontend's <audio>
     * element can play it directly.
     */
    public function audio(Request $request, CareNote $careNote)
    {
        abort_unless($request->user()->ownsTenant($careNote->tenant_id), 403);
        abort_unless($careNote->audio_path && Storage::disk('local')->exists($careNote->audio_path), 404);

        return Storage::disk('local')->response(
            $careNote->audio_path,
            null,
            $careNote->mime_type ? ['Content-Type' => $careNote->mime_type] : [],
        );
    }

    public function destroy(Request $request, CareNote $careNote)
    {
        $user = $request->user();

        abort_unless(
            $user->ownsTenant($careNote->tenant_id)
                && ($user->id === $careNote->author_id || $user->hasAnyRole(RoleAccess::CARE_LEADS)),
            403
        );

        if ($careNote->audio_path) {
            Storage::disk('local')->delete($careNote->audio_path);
        }
        $careNote->delete();

        return response()->noContent();
    }
}
