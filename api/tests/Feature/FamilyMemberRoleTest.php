<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\ServiceUsers\Models\ServiceUserContact;
use App\Modules\Staff\Models\StaffProfile;
use App\Modules\Tracking\Models\DutyPeriod;
use App\Modules\Visits\Models\Visit;
use App\Support\TenantContext;
use App\Support\Time\TenantClock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

/** Giving the Family Member role from User Roles & Permissions. */
class FamilyMemberRoleTest extends TestCase
{
    use RefreshDatabase;

    private Tenant $tenant;

    private User $admin;

    private ServiceUser $agnes;

    private ServiceUser $ruth;

    protected function setUp(): void
    {
        parent::setUp();

        $this->tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'Zimbabwe']);
        $this->admin = User::factory()->withRoles('Administrator')->create(['tenant_id' => $this->tenant->id]);
        $this->agnes = ServiceUser::create(['tenant_id' => $this->tenant->id, 'first_name' => 'Agnes', 'last_name' => 'Moyo']);
        $this->ruth = ServiceUser::create(['tenant_id' => $this->tenant->id, 'first_name' => 'Ruth', 'last_name' => 'Chikafu']);
    }

    private function carer(): User
    {
        $carer = User::factory()->withRoles('Carer / Domestic')->create(['tenant_id' => $this->tenant->id]);
        StaffProfile::create(['tenant_id' => $this->tenant->id, 'user_id' => $carer->id, 'employment_status' => 'active']);

        return $carer;
    }

    private function roles(User $user): array
    {
        app(PermissionRegistrar::class)->setPermissionsTeamId($user->tenant_id);

        return $user->fresh()->getRoleNames()->all();
    }

    public function test_an_administrator_can_add_a_family_login_for_several_clients(): void
    {
        $response = $this->actingAs($this->admin)->postJson('/api/v1/user-roles', [
            'name' => 'Mary Moyo',
            'email' => 'mary@family.test',
            'password' => 'password123',
            'roles' => ['Family Member'],
            'service_user_ids' => [$this->agnes->id, $this->ruth->id],
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.roles', ['Family Member'])
            ->assertJsonPath('data.clients', [
                ['id' => $this->agnes->id, 'name' => 'Agnes Moyo'],
                ['id' => $this->ruth->id, 'name' => 'Ruth Chikafu'],
            ]);

        app(TenantContext::class)->set(null);
        $mary = User::where('email', 'mary@family.test')->firstOrFail();
        $this->assertSame(['Family Member'], $this->roles($mary));
        // A relative is not staff.
        $this->assertFalse(StaffProfile::withoutTenantScope()->where('user_id', $mary->id)->exists());

        // The login sees exactly those two clients in the family portal.
        $this->actingAs($mary)->getJson('/api/v1/family-portal')
            ->assertOk()
            ->assertJsonCount(2, 'data');
        $this->actingAs($mary)->getJson('/api/v1/staff')->assertForbidden();
    }

    public function test_an_existing_contact_with_the_same_email_is_linked_rather_than_duplicated(): void
    {
        $contact = ServiceUserContact::create([
            'tenant_id' => $this->tenant->id, 'service_user_id' => $this->agnes->id,
            'type' => 'next_of_kin', 'name' => 'Mary Moyo', 'email' => 'Mary@Family.test',
        ]);

        $this->actingAs($this->admin)->postJson('/api/v1/user-roles', [
            'name' => 'Mary Moyo', 'email' => 'mary@family.test', 'password' => 'password123',
            'roles' => ['Family Member'], 'service_user_ids' => [$this->agnes->id],
        ])->assertCreated();

        app(TenantContext::class)->set(null);
        $this->assertSame(1, ServiceUserContact::withoutTenantScope()->where('service_user_id', $this->agnes->id)->count());
        $this->assertNotNull($contact->fresh()->user_id);
    }

    public function test_a_family_login_needs_a_client_and_cannot_also_be_staff(): void
    {
        $base = ['name' => 'Mary Moyo', 'email' => 'mary@family.test', 'password' => 'password123'];

        $this->actingAs($this->admin)->postJson('/api/v1/user-roles', [...$base, 'roles' => ['Family Member']])
            ->assertStatus(422)->assertJsonValidationErrors('service_user_ids');
        $this->actingAs($this->admin)->postJson('/api/v1/user-roles', [
            ...$base, 'roles' => ['Family Member', 'Carer / Domestic'], 'service_user_ids' => [$this->agnes->id],
        ])->assertStatus(422)->assertJsonValidationErrors('roles');
        $this->actingAs($this->admin)->postJson('/api/v1/user-roles', [
            ...$base, 'roles' => ['Family Member'], 'service_user_ids' => [999999],
        ])->assertStatus(422)->assertJsonValidationErrors('service_user_ids');
    }

    public function test_only_an_administrator_can_give_the_family_member_role(): void
    {
        $carer = $this->carer();
        $manager = User::factory()->withRoles('Manager')->create(['tenant_id' => $this->tenant->id]);

        $this->actingAs($manager)->patchJson("/api/v1/user-roles/{$carer->id}", [
            'roles' => ['Family Member'], 'service_user_ids' => [$this->agnes->id],
        ])->assertForbidden();
    }

    public function test_clients_from_another_organisation_cannot_be_given(): void
    {
        $other = Tenant::create(['name' => 'Tenant B', 'slug' => 'tenant-b', 'country' => 'Zimbabwe']);
        $theirs = ServiceUser::create(['tenant_id' => $other->id, 'first_name' => 'Not', 'last_name' => 'Yours']);

        $this->actingAs($this->admin)->postJson('/api/v1/user-roles', [
            'name' => 'Mary Moyo', 'email' => 'mary@family.test', 'password' => 'password123',
            'roles' => ['Family Member'], 'service_user_ids' => [$theirs->id],
        ])->assertStatus(422);
    }

    public function test_switching_a_carer_with_upcoming_visits_to_family_asks_first_then_hands_the_visits_back(): void
    {
        $carer = $this->carer();
        $today = TenantClock::today($this->tenant->id);
        $upcoming = Visit::create([
            'tenant_id' => $this->tenant->id, 'service_user_id' => $this->ruth->id, 'carer_id' => $carer->id,
            'visit_date' => $today, 'start_time' => '23:00', 'end_time' => '23:30', 'status' => 'scheduled',
        ]);
        $past = Visit::create([
            'tenant_id' => $this->tenant->id, 'service_user_id' => $this->ruth->id, 'carer_id' => $carer->id,
            'visit_date' => '2026-01-05', 'start_time' => '09:00', 'end_time' => '10:00', 'status' => 'completed',
        ]);
        $duty = DutyPeriod::create([
            'tenant_id' => $this->tenant->id, 'user_id' => $carer->id, 'started_at' => now()->subHour(),
            'start_lat' => -17.8, 'start_lng' => 31.0,
        ]);
        $payload = ['roles' => ['Family Member'], 'service_user_ids' => [$this->agnes->id]];

        // Not without saying so: the office has to know the visit needs a new carer.
        $this->actingAs($this->admin)->patchJson("/api/v1/user-roles/{$carer->id}", $payload)
            ->assertStatus(409)
            ->assertJsonPath('upcoming_visits', 1);
        $this->assertSame(['Carer / Domestic'], $this->roles($carer));

        $this->actingAs($this->admin)->patchJson("/api/v1/user-roles/{$carer->id}", [...$payload, 'unassign_upcoming' => true])
            ->assertOk()
            ->assertJsonPath('data.roles', ['Family Member'])
            ->assertJsonPath('data.clients.0.name', 'Agnes Moyo');

        app(TenantContext::class)->set(null);
        $this->assertNull($upcoming->fresh()->carer_id);
        // The record of who did past visits is kept.
        $this->assertSame($carer->id, $past->fresh()->carer_id);
        $this->assertNotNull($duty->fresh()->ended_at);
        $this->assertSame('Changed to a family login', $duty->fresh()->close_reason);
        $this->assertSame('inactive', StaffProfile::withoutTenantScope()->where('user_id', $carer->id)->value('employment_status'));

        // Gone from the Staff directory, and into the family portal instead.
        $ids = collect($this->actingAs($this->admin)->getJson('/api/v1/staff?per_page=100')->json('data'))->pluck('user_id');
        $this->assertNotContains($carer->id, $ids);
        $this->actingAs($carer->fresh())->getJson('/api/v1/family-portal')->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_a_carer_part_way_through_a_visit_cannot_be_switched(): void
    {
        $carer = $this->carer();
        Visit::create([
            'tenant_id' => $this->tenant->id, 'service_user_id' => $this->ruth->id, 'carer_id' => $carer->id,
            'visit_date' => TenantClock::today($this->tenant->id), 'start_time' => '00:00', 'end_time' => '23:59', 'status' => 'in_progress',
        ]);

        $this->actingAs($this->admin)->patchJson("/api/v1/user-roles/{$carer->id}", [
            'roles' => ['Family Member'], 'service_user_ids' => [$this->agnes->id], 'unassign_upcoming' => true,
        ])->assertStatus(422);
        $this->assertSame(['Carer / Domestic'], $this->roles($carer));
    }

    public function test_changing_a_family_logins_clients_and_switching_it_back_to_staff(): void
    {
        $this->actingAs($this->admin)->postJson('/api/v1/user-roles', [
            'name' => 'Mary Moyo', 'email' => 'mary@family.test', 'password' => 'password123',
            'roles' => ['Family Member'], 'service_user_ids' => [$this->agnes->id, $this->ruth->id],
        ])->assertCreated();
        app(TenantContext::class)->set(null);
        $mary = User::where('email', 'mary@family.test')->firstOrFail();

        $this->actingAs($this->admin)->patchJson("/api/v1/user-roles/{$mary->id}", [
            'roles' => ['Family Member'], 'service_user_ids' => [$this->ruth->id],
        ])->assertOk()->assertJsonPath('data.clients', [['id' => $this->ruth->id, 'name' => 'Ruth Chikafu']]);
        app(TenantContext::class)->set(null);
        // Agnes keeps Mary as a contact; she just has no portal access to her now.
        $this->assertNull(ServiceUserContact::withoutTenantScope()->where('service_user_id', $this->agnes->id)->value('user_id'));

        $this->actingAs($this->admin)->patchJson("/api/v1/user-roles/{$mary->id}", ['roles' => ['Carer / Domestic']])
            ->assertOk()
            ->assertJsonPath('data.roles', ['Carer / Domestic'])
            ->assertJsonMissingPath('data.clients');
        app(TenantContext::class)->set(null);
        $this->assertFalse(ServiceUserContact::withoutTenantScope()->where('user_id', $mary->id)->exists());
        $this->assertSame('active', StaffProfile::withoutTenantScope()->where('user_id', $mary->id)->value('employment_status'));
    }

    public function test_deleting_a_family_login_frees_its_client_contacts(): void
    {
        $this->actingAs($this->admin)->postJson('/api/v1/user-roles', [
            'name' => 'Mary Moyo', 'email' => 'mary@family.test', 'password' => 'password123',
            'roles' => ['Family Member'], 'service_user_ids' => [$this->agnes->id],
        ])->assertCreated();
        app(TenantContext::class)->set(null);
        $mary = User::where('email', 'mary@family.test')->firstOrFail();

        $this->actingAs($this->admin)->deleteJson("/api/v1/user-roles/{$mary->id}")->assertNoContent();

        app(TenantContext::class)->set(null);
        $contact = ServiceUserContact::withoutTenantScope()->where('service_user_id', $this->agnes->id)->firstOrFail();
        $this->assertNull($contact->user_id);
    }
}
