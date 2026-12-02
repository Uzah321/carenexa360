<?php

namespace App\Modules\Identity\Http\Requests;

use App\Models\User;
use App\Modules\Identity\Support\RoleAccess;
use App\Modules\Identity\Support\UserRoles;
use Illuminate\Foundation\Http\FormRequest;

class UpdateUserRoleRequest extends FormRequest
{
    public function authorize(): bool
    {
        /** @var User $targetUser */
        $targetUser = $this->route('user');

        if ($this->user()->isPlatformAdmin()) {
            return true;
        }

        return $this->user()->tenant_id === $targetUser->tenant_id
            && $this->user()->hasAnyRole(RoleAccess::ADMINISTRATION);
    }

    public function rules(): array
    {
        return UserRoles::rules();
    }
}
