<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\PermissionRegistrar;

/**
 * Replaces the 18 tenant roles with the seven staff roles of the new
 * role-based access (plus Family Member for the family portal). Everyone on
 * a retired role moves to the closest new one, and keeps any other roles
 * they hold. The lists are written out here rather than read from
 * DefaultRoles, so this migration means the same thing however those
 * constants change later.
 */
return new class extends Migration
{
    private const PLATFORM_TEAM_ID = 0;

    private const NEW_ROLES = [
        'Administrator',
        'Manager',
        'Privacy Officer',
        'Operations Management',
        'Staff Allocation',
        'Nurse / Senior Carer',
        'Carer / Domestic',
        'Family Member',
    ];

    /** Retired role => the role its holders move to (null: nobody moves, the role just goes). */
    private const MOVES = [
        'Organization Owner' => 'Administrator',
        'Organization Admin' => 'Administrator',
        'Branch Manager' => 'Manager',
        'HR Officer' => 'Manager',
        'Compliance Officer' => 'Manager',
        'Care Manager' => 'Operations Management',
        'Care Coordinator' => 'Staff Allocation',
        'Finance Officer' => 'Staff Allocation',
        'Auditor' => 'Privacy Officer',
        'Nurse' => 'Nurse / Senior Carer',
        'Senior Carer' => 'Nurse / Senior Carer',
        'Doctor' => 'Nurse / Senior Carer',
        'Therapist' => 'Nurse / Senior Carer',
        'Pharmacist' => 'Nurse / Senior Carer',
        'Carer / Support Worker' => 'Carer / Domestic',
        'Receptionist' => 'Carer / Domestic',
        // Never had a portal or any access of its own.
        'Service User / Patient' => null,
    ];

    public function up(): void
    {
        DB::transaction(function () {
            $tenantIds = DB::table('tenants')->pluck('id')
                ->merge(DB::table('roles')->where('tenant_id', '!=', self::PLATFORM_TEAM_ID)->distinct()->pluck('tenant_id'))
                ->unique();

            foreach ($tenantIds as $tenantId) {
                $this->consolidate((int) $tenantId);
            }
        });

        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    private function consolidate(int $tenantId): void
    {
        $now = now();

        foreach (self::NEW_ROLES as $name) {
            DB::table('roles')->insertOrIgnore([
                'name' => $name,
                'guard_name' => 'web',
                'tenant_id' => $tenantId,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }

        $roleIds = DB::table('roles')->where('tenant_id', $tenantId)->pluck('id', 'name');

        foreach (self::MOVES as $retired => $replacement) {
            $retiredId = $roleIds[$retired] ?? null;
            if (! $retiredId) {
                continue;
            }

            if ($replacement) {
                $holders = DB::table('model_has_roles')->where('role_id', $retiredId)->get();

                foreach ($holders as $holder) {
                    DB::table('model_has_roles')->insertOrIgnore([
                        'role_id' => $roleIds[$replacement],
                        'model_type' => $holder->model_type,
                        'model_id' => $holder->model_id,
                        'tenant_id' => $holder->tenant_id,
                    ]);
                }
            }

            DB::table('model_has_roles')->where('role_id', $retiredId)->delete();
            DB::table('role_has_permissions')->where('role_id', $retiredId)->delete();
            DB::table('roles')->where('id', $retiredId)->delete();
        }
    }

    public function down(): void
    {
        // Not reversible: several old roles became one, so who held which
        // old role isn't kept.
    }
};
