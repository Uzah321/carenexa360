<?php

namespace App\Modules\Documents\Support;

use App\Models\User;
use App\Modules\Documents\Models\Document;
use App\Modules\ServiceUsers\Models\ServiceUser;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;

/** Keeps an uploaded client file on the private disk and records it. */
class DocumentStore
{
    /** @param  array{category?: ?string, expiry_date?: ?string, visible_to_family?: ?bool}  $details */
    public static function forServiceUser(ServiceUser $serviceUser, UploadedFile $file, User $user, array $details = []): Document
    {
        $storedName = Str::uuid()->toString().'.'.$file->getClientOriginalExtension();
        $path = $file->storeAs("documents/{$serviceUser->tenant_id}/{$serviceUser->id}", $storedName, 'local');

        return $serviceUser->documents()->create([
            'tenant_id' => $serviceUser->tenant_id,
            'category' => $details['category'] ?? null,
            'original_filename' => $file->getClientOriginalName(),
            'path' => $path,
            'mime_type' => $file->getClientMimeType(),
            'size' => $file->getSize(),
            'version' => 1,
            'uploaded_by' => $user->id,
            'expiry_date' => $details['expiry_date'] ?? null,
            'visible_to_family' => $details['visible_to_family'] ?? false,
        ]);
    }
}
