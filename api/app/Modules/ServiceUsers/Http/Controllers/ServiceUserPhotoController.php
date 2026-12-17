<?php

namespace App\Modules\ServiceUsers\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\ServiceUsers\Http\Resources\ServiceUserResource;
use App\Modules\ServiceUsers\Models\ServiceUser;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * The client's profile photograph: shown beside their name and on the
 * printable profile. Kept on the private disk like every other client
 * file, so it's only ever served to signed-in staff of the same tenant.
 */
class ServiceUserPhotoController extends Controller
{
    public function show(Request $request, ServiceUser $serviceUser)
    {
        abort_unless($request->user()->ownsTenant($serviceUser->tenant_id), 403);
        abort_unless($serviceUser->photo_path && Storage::disk('local')->exists($serviceUser->photo_path), 404);

        return Storage::disk('local')->response($serviceUser->photo_path, null, [
            // The URL carries a version that changes with the photo, so a
            // cached copy is never out of date.
            'Cache-Control' => 'private, max-age=86400',
        ]);
    }

    public function store(Request $request, ServiceUser $serviceUser)
    {
        abort_unless($request->user()->ownsTenant($serviceUser->tenant_id), 403);

        $validated = $request->validate([
            'photo' => ['required', 'file', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
        ]);

        $file = $validated['photo'];
        $path = $file->storeAs(
            "service-user-photos/{$serviceUser->tenant_id}/{$serviceUser->id}",
            Str::uuid()->toString().'.'.($file->guessExtension() ?: 'jpg'),
            'local',
        );

        $previous = $serviceUser->photo_path;
        $serviceUser->update(['photo_path' => $path]);

        if ($previous && $previous !== $path) {
            Storage::disk('local')->delete($previous);
        }

        return new ServiceUserResource($serviceUser->fresh()->load(ServiceUserController::RELATIONS));
    }

    public function destroy(Request $request, ServiceUser $serviceUser)
    {
        abort_unless($request->user()->ownsTenant($serviceUser->tenant_id), 403);

        if ($serviceUser->photo_path) {
            Storage::disk('local')->delete($serviceUser->photo_path);
            $serviceUser->update(['photo_path' => null]);
        }

        return new ServiceUserResource($serviceUser->fresh()->load(ServiceUserController::RELATIONS));
    }
}
