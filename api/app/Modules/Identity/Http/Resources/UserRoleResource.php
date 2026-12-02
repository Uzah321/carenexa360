<?php

namespace App\Modules\Identity\Http\Resources;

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
        ];
    }
}
