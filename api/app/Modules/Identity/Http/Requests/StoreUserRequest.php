<?php

namespace App\Modules\Identity\Http\Requests;

use App\Modules\Identity\Support\FamilyMembers;
use App\Modules\Identity\Support\RoleAccess;
use Illuminate\Foundation\Http\FormRequest;

class StoreUserRequest extends FormRequest
{
    public function authorize(): bool
    {
        return ! $this->user()->isPlatformAdmin()
            && $this->user()->hasAnyRole(RoleAccess::ADMINISTRATION);
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8'],
            // Staff roles, or the Family Member role on its own with the
            // clients that login may see.
            ...FamilyMembers::rules($this->all()),
        ];
    }
}
