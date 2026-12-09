<?php

namespace App\Modules\Identity\Http\Resources;

use App\Modules\Identity\Support\DefaultRoles;
use App\Modules\Identity\Support\UserRoles;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class UserRoleResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'status' => $this->status,
            'job_title' => $this->whenLoaded('staffProfile', fn () => $this->staffProfile?->job_title),
            'roles' => UserRoles::sorted($this->getRoleNames()),
            // The clients a Family Member login sees in the family portal.
            'clients' => $this->when(
                $this->hasRole(DefaultRoles::FAMILY_MEMBER),
                fn () => $this->portalContacts->loadMissing('serviceUser')
                    ->filter(fn ($contact) => $contact->serviceUser)
                    ->map(fn ($contact) => [
                        'id' => $contact->serviceUser->id,
                        'name' => trim($contact->serviceUser->first_name.' '.$contact->serviceUser->last_name),
                    ])
                    ->unique('id')->sortBy('name')->values(),
            ),
        ];
    }
}
