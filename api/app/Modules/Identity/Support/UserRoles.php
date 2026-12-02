<?php

namespace App\Modules\Identity\Support;

use App\Models\User;
use App\Notifications\AssignmentMessages;
use App\Support\AssignmentNotifier;
use Illuminate\Support\Collection;
use Illuminate\Validation\Rule;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

/**
 * Giving a staff account its roles. Shared by User Roles & Permissions and
 * the Staff page so both validate, store and announce roles the same way.
 * A person can hold several roles and gets everything any of them allows.
 */
class UserRoles
{
    /**
     * Validation for a `roles` field: at least one staff role, no repeats.
     * The family-portal role never goes on a staff account.
     */
    public static function rules(): array
    {
        return [
            'roles' => ['required', 'array', 'min:1'],
            'roles.*' => ['required', 'string', 'distinct', Rule::in(DefaultRoles::STAFF_ROLES)],
        ];
    }

    /**
     * Only someone with RoleAccess::ADMINISTRATION may give an office role.
     * Anyone else adding staff can give front-line roles only (see
     * DefaultRoles::FRONT_LINE_ROLES).
     */
    public static function assertCanGive(User $actor, array $roleNames): void
    {
        if ($actor->hasAnyRole(RoleAccess::ADMINISTRATION)) {
            return;
        }

        abort_if(
            array_diff($roleNames, DefaultRoles::FRONT_LINE_ROLES) !== [],
            403,
            'Only an Administrator can give office roles. You can add Nurse / Senior Carer and Carer / Domestic staff.'
        );
    }

    /**
     * Sets the user's roles to exactly these, under their own tenant.
     *
     * @return list<string> the roles they didn't have before
     */
    public static function sync(User $user, array $roleNames): array
    {
        // A platform admin acting on another tenant's user has that tenant's
        // team context unset, so roles would be filed under the wrong team.
        app(PermissionRegistrar::class)->setPermissionsTeamId($user->tenant_id);

        $roles = Role::where('tenant_id', $user->tenant_id)->whereIn('name', $roleNames)->get();
        abort_if($roles->count() !== count(array_unique($roleNames)), 422, 'One of those roles does not exist.');

        $before = $user->getRoleNames();
        $user->syncRoles(static::sorted($roles));

        return $roles->pluck('name')->diff($before)->values()->all();
    }

    /** Emails the user about roles they've just been given. */
    public static function announce(User $user, array $addedRoles, bool $newAccount): void
    {
        if ($addedRoles !== []) {
            AssignmentNotifier::notify($user, AssignmentMessages::role(static::sorted($addedRoles), $newAccount));
        }
    }

    /** Roles (models or names) in the order DefaultRoles lists them, highest access first. */
    public static function sorted(Collection|array $roles): array
    {
        return collect($roles)
            ->sortBy(fn ($role) => array_search($role instanceof Role ? $role->name : $role, DefaultRoles::TENANT_ROLES, true))
            ->values()
            ->all();
    }
}
