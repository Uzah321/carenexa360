<?php

namespace App\Modules\Identity\Http\Requests;

use App\Models\User;
use App\Modules\Identity\Support\FamilyMembers;
use App\Modules\Identity\Support\RoleAccess;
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
        return [
            ...FamilyMembers::rules($this->all()),
            // Confirms that a staff account's upcoming visits may be
            // unassigned when it becomes a family login.
            'unassign_upcoming' => ['sometimes', 'boolean'],
        ];
    }
}
