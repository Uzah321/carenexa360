<?php

namespace App\Modules\Identity\Support;

class DefaultRoles
{
    /**
     * spatie/laravel-permission's "teams" feature requires a non-null team id
     * in its pivot tables' composite primary keys, so platform-wide roles
     * (not scoped to any real tenant) use this reserved sentinel instead of null.
     */
    public const PLATFORM_TEAM_ID = 0;

    public const PLATFORM_SUPER_ADMIN = 'Platform Super Admin';

    /*
     * The staff roles, highest access first. What each one can reach is set
     * in RoleAccess. A person can hold several and gets everything any of
     * them allows.
     */
    public const ADMINISTRATOR = 'Administrator';

    public const MANAGER = 'Manager';

    public const PRIVACY_OFFICER = 'Privacy Officer';

    public const OPERATIONS_MANAGEMENT = 'Operations Management';

    public const STAFF_ALLOCATION = 'Staff Allocation';

    public const NURSE_SENIOR_CARER = 'Nurse / Senior Carer';

    public const CARER_DOMESTIC = 'Carer / Domestic';

    /**
     * A relative's login to the family portal, not a staff role. The
     * StaffOnly middleware and the portal-access grant both key off it.
     */
    public const FAMILY_MEMBER = 'Family Member';

    /** Roles a staff account can be given. */
    public const STAFF_ROLES = [
        self::ADMINISTRATOR,
        self::MANAGER,
        self::PRIVACY_OFFICER,
        self::OPERATIONS_MANAGEMENT,
        self::STAFF_ALLOCATION,
        self::NURSE_SENIOR_CARER,
        self::CARER_DOMESTIC,
    ];

    /**
     * The roles someone without RoleAccess::ROLE_ASSIGNMENT may give when
     * adding a staff member. That person also sets the new account's
     * password, so letting them hand out an office role would let them make
     * themselves a login with more access than they have.
     */
    public const FRONT_LINE_ROLES = [
        self::NURSE_SENIOR_CARER,
        self::CARER_DOMESTIC,
    ];

    /** Every role a tenant is seeded with (see TenantObserver). */
    public const TENANT_ROLES = [
        ...self::STAFF_ROLES,
        self::FAMILY_MEMBER,
    ];
}
