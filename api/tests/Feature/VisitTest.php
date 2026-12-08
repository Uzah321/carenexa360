<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\Staff\Models\StaffProfile;
use App\Notifications\VisitAssignedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

class VisitTest extends TestCase
{
    use RefreshDatabase;

    protected function makeTenantWithCarer(): array
    {
        $tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'Zimbabwe']);
        $admin = User::factory()->create(['tenant_id' => $tenant->id]);
        $carer = User::factory()->create(['tenant_id' => $tenant->id]);
        $serviceUser = ServiceUser::create([
            'tenant_id' => $tenant->id,
            'first_name' => 'John',
            'last_name' => 'Smith',
        ]);

        $this->assignRole($admin, $tenant, 'Administrator');

        return compact('tenant', 'admin', 'carer', 'serviceUser');
    }

    protected function assignRole(User $user, Tenant $tenant, string $roleName): void
    {
        app(PermissionRegistrar::class)->setPermissionsTeamId($tenant->id);
        $user->assignRole(Role::where(['name' => $roleName, 'tenant_id' => $tenant->id])->firstOrFail());
    }

    public function test_tenant_user_can_create_a_single_visit(): void
    {
        ['admin' => $admin, 'carer' => $carer, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();

        $response = $this->actingAs($admin)->postJson('/api/v1/visits', [
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '09:30',
            'care_tasks' => ['Morning wash', 'Breakfast'],
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.status', 'scheduled')
            ->assertJsonPath('data.care_tasks.0', 'Morning wash')
            ->assertJsonPath('warnings', []);
    }

    public function test_assigning_a_carer_on_create_emails_them(): void
    {
        Notification::fake();
        ['admin' => $admin, 'carer' => $carer, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();

        $this->actingAs($admin)->postJson('/api/v1/visits', [
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '09:30',
        ])->assertCreated();

        Notification::assertSentTo($carer, VisitAssignedNotification::class);
    }

    public function test_creating_an_unassigned_visit_sends_no_email(): void
    {
        Notification::fake();
        ['admin' => $admin, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();

        $this->actingAs($admin)->postJson('/api/v1/visits', [
            'service_user_id' => $serviceUser->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '09:30',
        ])->assertCreated();

        Notification::assertNothingSent();
    }

    public function test_recurring_visit_generates_one_row_per_matching_weekday(): void
    {
        ['admin' => $admin, 'carer' => $carer, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();

        // 2026-09-07 is a Monday. Ask for Mon/Wed/Fri through 2026-09-18 (two weeks).
        $response = $this->actingAs($admin)->postJson('/api/v1/visits', [
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-07',
            'start_time' => '09:00',
            'end_time' => '09:30',
            'recurrence' => [
                'weekdays' => [1, 3, 5],
                'until' => '2026-09-18',
            ],
        ]);

        $response->assertCreated();
        $this->assertCount(6, $response->json('data'));
        $this->assertDatabaseCount('visits', 6);
    }

    public function test_a_recurring_booking_sends_one_summary_email_not_one_per_occurrence(): void
    {
        Notification::fake();
        ['admin' => $admin, 'carer' => $carer, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();

        // Same Mon/Wed/Fri series as the test above — 6 visits, one carer.
        $this->actingAs($admin)->postJson('/api/v1/visits', [
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-07',
            'start_time' => '09:00',
            'end_time' => '09:30',
            'recurrence' => [
                'weekdays' => [1, 3, 5],
                'until' => '2026-09-18',
            ],
        ])->assertCreated();

        Notification::assertSentToTimes($carer, VisitAssignedNotification::class, 1);
    }

    public function test_carer_cannot_be_double_booked(): void
    {
        ['admin' => $admin, 'carer' => $carer, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();

        $this->actingAs($admin)->postJson('/api/v1/visits', [
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '10:00',
        ])->assertCreated();

        $response = $this->actingAs($admin)->postJson('/api/v1/visits', [
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:30',
            'end_time' => '10:30',
        ]);

        $response->assertUnprocessable()->assertJsonValidationErrors('carer_id');
    }

    public function test_skill_mismatch_warns_but_does_not_block(): void
    {
        ['admin' => $admin, 'carer' => $carer, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();

        StaffProfile::create([
            'tenant_id' => $admin->tenant_id,
            'user_id' => $carer->id,
            'skills' => ['manual_handling'],
        ]);

        $response = $this->actingAs($admin)->postJson('/api/v1/visits', [
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '09:30',
            'required_skills' => ['manual_handling', 'medication_administration'],
        ]);

        $response->assertCreated();
        $this->assertNotEmpty($response->json('warnings'));
        $this->assertStringContainsString('medication_administration', $response->json('warnings.0'));
    }

    public function test_a_carer_can_tick_off_care_tasks_and_medication_during_a_visit(): void
    {
        ['admin' => $admin, 'carer' => $carer, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();
        $visit = \App\Modules\Visits\Models\Visit::create([
            'tenant_id' => $admin->tenant_id,
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '10:00',
            'status' => 'in_progress',
            'care_tasks' => ['Assist with washing', 'Prepare breakfast'],
            'medication_tasks' => true,
        ]);

        $response = $this->actingAs($carer)->patchJson("/api/v1/visits/{$visit->id}", [
            'completed_care_tasks' => ['Assist with washing'],
            'medication_tasks_completed' => true,
        ]);

        $response->assertOk()
            ->assertJsonPath('data.completed_care_tasks', ['Assist with washing'])
            ->assertJsonPath('data.medication_tasks_completed', true);

        // The untouched task list must survive — ticking one task off must
        // not silently clear the others.
        $this->assertSame(['Assist with washing', 'Prepare breakfast'], $visit->fresh()->care_tasks);
    }

    public function test_platform_admin_can_update_any_tenants_visit(): void
    {
        ['tenant' => $tenant, 'carer' => $carer, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();
        $visit = \App\Modules\Visits\Models\Visit::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '09:30',
        ]);
        $platformAdmin = User::factory()->create(['tenant_id' => null]);

        $this->actingAs($platformAdmin)
            ->patchJson("/api/v1/visits/{$visit->id}", ['notes' => 'Reviewed by platform support.'])
            ->assertOk()
            ->assertJsonPath('data.notes', 'Reviewed by platform support.');
    }

    public function test_tenant_user_cannot_view_another_tenants_visit(): void
    {
        ['carer' => $carerA] = $this->makeTenantWithCarer();
        $tenantB = Tenant::create(['name' => 'Tenant B', 'slug' => 'tenant-b', 'country' => 'UK']);
        $userB = User::factory()->create(['tenant_id' => $tenantB->id]);
        $serviceUserB = ServiceUser::create([
            'tenant_id' => $tenantB->id, 'first_name' => 'Jane', 'last_name' => 'Doe',
        ]);
        $visitB = \App\Modules\Visits\Models\Visit::create([
            'tenant_id' => $tenantB->id,
            'service_user_id' => $serviceUserB->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '09:30',
        ]);

        $tenantA = Tenant::create(['name' => 'Tenant A2', 'slug' => 'tenant-a2', 'country' => 'Zimbabwe']);
        $userA = User::factory()->create(['tenant_id' => $tenantA->id]);

        $this->actingAs($userA)
            ->getJson("/api/v1/visits/{$visitB->id}")
            ->assertForbidden();
    }

    public function test_a_carer_cannot_reschedule_or_reassign_a_visit(): void
    {
        ['tenant' => $tenant, 'carer' => $carer, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();
        $this->assignRole($carer, $tenant, 'Carer / Domestic');
        $visit = \App\Modules\Visits\Models\Visit::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '10:00',
        ]);

        $this->actingAs($carer)
            ->patchJson("/api/v1/visits/{$visit->id}", ['start_time' => '11:00', 'end_time' => '12:00'])
            ->assertForbidden();

        // Same carer, same visit — a non-schedule field (notes) is still fine.
        $this->actingAs($carer)
            ->patchJson("/api/v1/visits/{$visit->id}", ['notes' => 'Client asked to reschedule.'])
            ->assertOk();
    }

    public function test_a_carer_cannot_create_a_visit(): void
    {
        ['tenant' => $tenant, 'carer' => $carer, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();
        $this->assignRole($carer, $tenant, 'Carer / Domestic');

        $this->actingAs($carer)->postJson('/api/v1/visits', [
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '09:30',
        ])->assertForbidden();

        $this->assertDatabaseCount('visits', 0);
    }

    public function test_a_care_coordinator_can_reassign_a_visit(): void
    {
        ['tenant' => $tenant, 'carer' => $carerA, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();
        $carerB = User::factory()->create(['tenant_id' => $tenant->id]);
        $coordinator = User::factory()->create(['tenant_id' => $tenant->id]);
        $this->assignRole($coordinator, $tenant, 'Staff Allocation');
        $visit = \App\Modules\Visits\Models\Visit::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carerA->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '10:00',
        ]);

        $this->actingAs($coordinator)
            ->patchJson("/api/v1/visits/{$visit->id}", ['carer_id' => $carerB->id])
            ->assertOk()
            ->assertJsonPath('data.carer_id', $carerB->id);
    }

    public function test_reassigning_a_visit_emails_the_new_carer_but_not_the_previous_one(): void
    {
        Notification::fake();
        ['tenant' => $tenant, 'carer' => $carerA, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();
        $carerB = User::factory()->create(['tenant_id' => $tenant->id]);
        $coordinator = User::factory()->create(['tenant_id' => $tenant->id]);
        $this->assignRole($coordinator, $tenant, 'Staff Allocation');
        $visit = \App\Modules\Visits\Models\Visit::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carerA->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '10:00',
        ]);

        $this->actingAs($coordinator)
            ->patchJson("/api/v1/visits/{$visit->id}", ['carer_id' => $carerB->id])
            ->assertOk();

        Notification::assertSentTo($carerB, VisitAssignedNotification::class);
        Notification::assertNotSentTo($carerA, VisitAssignedNotification::class);
    }

    public function test_unassigning_a_visit_sends_no_email(): void
    {
        Notification::fake();
        ['tenant' => $tenant, 'carer' => $carer, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();
        $coordinator = User::factory()->create(['tenant_id' => $tenant->id]);
        $this->assignRole($coordinator, $tenant, 'Staff Allocation');
        $visit = \App\Modules\Visits\Models\Visit::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '10:00',
        ]);

        $this->actingAs($coordinator)
            ->patchJson("/api/v1/visits/{$visit->id}", ['carer_id' => null])
            ->assertOk();

        Notification::assertNothingSent();
    }

    public function test_editing_a_visit_without_changing_carer_sends_no_email(): void
    {
        Notification::fake();
        ['tenant' => $tenant, 'carer' => $carer, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();
        $coordinator = User::factory()->create(['tenant_id' => $tenant->id]);
        $this->assignRole($coordinator, $tenant, 'Staff Allocation');
        $visit = \App\Modules\Visits\Models\Visit::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '10:00',
        ]);

        $this->actingAs($coordinator)
            ->patchJson("/api/v1/visits/{$visit->id}", ['carer_id' => $carer->id, 'notes' => 'No change of carer.'])
            ->assertOk();

        Notification::assertNothingSent();
    }

    public function test_the_schedule_returns_every_visit_in_the_range_without_paging(): void
    {
        ['tenant' => $tenant, 'admin' => $admin, 'serviceUser' => $serviceUser] = $this->makeTenantWithCarer();

        // More than index()'s 100-per-page ceiling, all on the one day.
        foreach (range(0, 119) as $i) {
            \App\Modules\Visits\Models\Visit::create([
                'tenant_id' => $tenant->id,
                'service_user_id' => $serviceUser->id,
                'visit_date' => '2026-12-02',
                'start_time' => sprintf('%02d:%02d', intdiv($i * 10, 60) + 1, ($i * 10) % 60),
                'end_time' => sprintf('%02d:%02d', intdiv($i * 10 + 10, 60) + 1, ($i * 10 + 10) % 60),
            ]);
        }
        foreach (['2026-12-01', '2026-12-08'] as $outside) {
            \App\Modules\Visits\Models\Visit::create([
                'tenant_id' => $tenant->id,
                'service_user_id' => $serviceUser->id,
                'visit_date' => $outside,
                'start_time' => '09:00',
                'end_time' => '10:00',
            ]);
        }

        $this->actingAs($admin)
            ->getJson('/api/v1/visits/schedule?from=2026-12-02&to=2026-12-02')
            ->assertOk()
            ->assertJsonCount(120, 'data')
            ->assertJsonPath('data.0.start_time', '01:00');

        $this->actingAs($admin)
            ->getJson('/api/v1/visits/schedule?from=2026-12-02&to=2026-12-08')
            ->assertOk()
            ->assertJsonCount(121, 'data');
    }

    public function test_the_schedule_is_for_scheduling_roles_only_and_at_most_two_weeks(): void
    {
        ['tenant' => $tenant, 'admin' => $admin, 'carer' => $carer] = $this->makeTenantWithCarer();
        $this->assignRole($carer, $tenant, 'Carer / Domestic');

        $this->actingAs($carer)
            ->getJson('/api/v1/visits/schedule?from=2026-12-02&to=2026-12-02')
            ->assertForbidden();

        $this->actingAs($admin)
            ->getJson('/api/v1/visits/schedule?from=2026-12-01&to=2026-12-15')
            ->assertUnprocessable()
            ->assertJsonValidationErrors('to');

        $this->actingAs($admin)
            ->getJson('/api/v1/visits/schedule?from=2026-12-08&to=2026-12-01')
            ->assertUnprocessable();

        $this->actingAs($admin)
            ->getJson('/api/v1/visits/schedule?from=2026-12-01&to=2026-12-14')
            ->assertOk();
    }
}
