<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\ServiceUsers\Models\ServiceUserContact;
use App\Modules\Staff\Models\StaffProfile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

class UserRoleTest extends TestCase
{
    use RefreshDatabase;

    protected function makeStaffWithRole(Tenant $tenant, string ...$roleNames): User
    {
        $user = User::factory()->create(['tenant_id' => $tenant->id]);
        StaffProfile::create(['tenant_id' => $tenant->id, 'user_id' => $user->id]);

        app(PermissionRegistrar::class)->setPermissionsTeamId($tenant->id);
        $user->assignRole(Role::where('tenant_id', $tenant->id)->whereIn('name', $roleNames ?: ['Carer / Domestic'])->get());

        return $user;
    }

    protected function tenant(string $slug = 'tenant-a'): Tenant
    {
        return Tenant::create(['name' => ucfirst($slug), 'slug' => $slug, 'country' => 'Zimbabwe']);
    }

    public function test_an_administrator_can_list_staff_with_their_roles(): void
    {
        $tenant = $this->tenant();
        $admin = $this->makeStaffWithRole($tenant, 'Administrator');
        $carer = $this->makeStaffWithRole($tenant, 'Carer / Domestic', 'Staff Allocation');

        $response = $this->actingAs($admin)->getJson('/api/v1/user-roles');

        $response->assertOk();
        // Highest access first.
        $this->assertSame(['Staff Allocation', 'Carer / Domestic'], collect($response->json('data'))->firstWhere('id', $carer->id)['roles']);
    }

    public function test_family_member_logins_are_listed_with_the_clients_they_see(): void
    {
        $tenant = $this->tenant();
        $admin = $this->makeStaffWithRole($tenant, 'Administrator');
        $client = ServiceUser::create(['tenant_id' => $tenant->id, 'first_name' => 'Agnes', 'last_name' => 'Moyo']);
        $familyMember = User::factory()->create(['tenant_id' => $tenant->id]);
        app(PermissionRegistrar::class)->setPermissionsTeamId($tenant->id);
        $familyMember->assignRole(Role::where(['name' => 'Family Member', 'tenant_id' => $tenant->id])->firstOrFail());
        ServiceUserContact::create([
            'tenant_id' => $tenant->id, 'service_user_id' => $client->id, 'user_id' => $familyMember->id,
            'type' => 'family', 'name' => $familyMember->name,
        ]);

        $response = $this->actingAs($admin)->getJson('/api/v1/user-roles');

        $row = collect($response->json('data'))->firstWhere('id', $familyMember->id);
        $this->assertSame(['Family Member'], $row['roles']);
        $this->assertSame([['id' => $client->id, 'name' => 'Agnes Moyo']], $row['clients']);
        // Staff rows don't carry a client list.
        $this->assertArrayNotHasKey('clients', collect($response->json('data'))->firstWhere('id', $admin->id));
    }

    public function test_an_administrator_can_give_someone_several_roles(): void
    {
        $tenant = $this->tenant();
        $admin = $this->makeStaffWithRole($tenant, 'Administrator');
        $carer = $this->makeStaffWithRole($tenant, 'Carer / Domestic');

        $response = $this->actingAs($admin)->patchJson("/api/v1/user-roles/{$carer->id}", [
            'roles' => ['Nurse / Senior Carer', 'Staff Allocation'],
        ]);

        $response->assertOk()->assertJsonPath('data.roles', ['Staff Allocation', 'Nurse / Senior Carer']);
        app(PermissionRegistrar::class)->setPermissionsTeamId($tenant->id);
        $fresh = $carer->fresh();
        $this->assertTrue($fresh->hasRole('Nurse / Senior Carer'));
        $this->assertTrue($fresh->hasRole('Staff Allocation'));
        $this->assertFalse($fresh->hasRole('Carer / Domestic'));
    }

    public function test_an_administrator_can_make_or_unmake_another_administrator(): void
    {
        $tenant = $this->tenant();
        $admin = $this->makeStaffWithRole($tenant, 'Administrator');
        $otherAdmin = $this->makeStaffWithRole($tenant, 'Administrator');
        $carer = $this->makeStaffWithRole($tenant, 'Carer / Domestic');

        $this->actingAs($admin)->patchJson("/api/v1/user-roles/{$carer->id}", ['roles' => ['Administrator']])->assertOk();
        $this->actingAs($admin)->patchJson("/api/v1/user-roles/{$otherAdmin->id}", ['roles' => ['Manager']])
            ->assertOk()
            ->assertJsonPath('data.roles', ['Manager']);
    }

    public function test_someone_needs_at_least_one_role(): void
    {
        $tenant = $this->tenant();
        $admin = $this->makeStaffWithRole($tenant, 'Administrator');
        $carer = $this->makeStaffWithRole($tenant);

        $this->actingAs($admin)->patchJson("/api/v1/user-roles/{$carer->id}", ['roles' => []])->assertStatus(422);
    }

    public function test_only_an_administrator_can_change_roles(): void
    {
        $tenant = $this->tenant();
        $other = $this->makeStaffWithRole($tenant, 'Nurse / Senior Carer');

        foreach (['Manager', 'Operations Management', 'Privacy Officer', 'Staff Allocation', 'Nurse / Senior Carer', 'Carer / Domestic'] as $role) {
            $this->actingAs($this->makeStaffWithRole($tenant, $role))
                ->patchJson("/api/v1/user-roles/{$other->id}", ['roles' => ['Administrator']])
                ->assertForbidden();
        }
    }

    public function test_retired_and_unknown_roles_are_rejected(): void
    {
        $tenant = $this->tenant();
        $admin = $this->makeStaffWithRole($tenant, 'Administrator');
        $carer = $this->makeStaffWithRole($tenant);

        foreach (['Supreme Overlord', 'Organization Owner', 'Care Manager'] as $role) {
            $this->actingAs($admin)
                ->patchJson("/api/v1/user-roles/{$carer->id}", ['roles' => [$role]])
                ->assertStatus(422);
        }
    }

    public function test_an_administrator_from_another_tenant_cannot_change_this_staff_members_roles(): void
    {
        $tenantA = $this->tenant('tenant-a');
        $carerA = $this->makeStaffWithRole($tenantA);
        $tenantB = $this->tenant('tenant-b');
        $adminB = $this->makeStaffWithRole($tenantB, 'Administrator');

        $this->actingAs($adminB)
            ->patchJson("/api/v1/user-roles/{$carerA->id}", ['roles' => ['Administrator']])
            ->assertForbidden();
    }

    public function test_nobody_can_change_their_own_roles(): void
    {
        $tenant = $this->tenant();
        $admin = $this->makeStaffWithRole($tenant, 'Administrator');

        $this->actingAs($admin)
            ->patchJson("/api/v1/user-roles/{$admin->id}", ['roles' => ['Carer / Domestic']])
            ->assertStatus(422);
    }

    public function test_an_administrator_can_create_an_account_with_several_roles(): void
    {
        $tenant = $this->tenant();
        $admin = $this->makeStaffWithRole($tenant, 'Administrator');

        $this->actingAs($admin)->postJson('/api/v1/user-roles', [
            'name' => 'Pat Office',
            'email' => 'pat@example.test',
            'password' => 'password123',
            'roles' => ['Operations Management', 'Privacy Officer'],
        ])->assertCreated()->assertJsonPath('data.roles', ['Privacy Officer', 'Operations Management']);
    }
}
