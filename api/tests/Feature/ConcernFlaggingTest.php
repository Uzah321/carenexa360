<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\Visits\Models\Visit;
use App\Notifications\AssignmentNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

class ConcernFlaggingTest extends TestCase
{
    use RefreshDatabase;

    protected function assignRole(User $user, Tenant $tenant, string $roleName): void
    {
        app(PermissionRegistrar::class)->setPermissionsTeamId($tenant->id);
        $user->assignRole(Role::where(['name' => $roleName, 'tenant_id' => $tenant->id])->firstOrFail());
    }

    public function test_a_carer_flagging_a_concern_from_a_visit_links_it_and_emails_the_managers(): void
    {
        Notification::fake();

        $tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'Zimbabwe']);
        $otherTenant = Tenant::create(['name' => 'Tenant B', 'slug' => 'tenant-b', 'country' => 'Zimbabwe']);

        $carer = User::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Amy Carer']);
        $this->assignRole($carer, $tenant, 'Carer / Domestic');
        $manager = User::factory()->create(['tenant_id' => $tenant->id]);
        $this->assignRole($manager, $tenant, 'Operations Management');
        $coordinator = User::factory()->create(['tenant_id' => $tenant->id]);
        $this->assignRole($coordinator, $tenant, 'Staff Allocation');
        $otherManager = User::factory()->create(['tenant_id' => $otherTenant->id]);
        $this->assignRole($otherManager, $otherTenant, 'Operations Management');

        $serviceUser = ServiceUser::create(['tenant_id' => $tenant->id, 'first_name' => 'John', 'last_name' => 'Smith']);
        $visit = Visit::create([
            'tenant_id' => $tenant->id, 'service_user_id' => $serviceUser->id, 'carer_id' => $carer->id,
            'visit_date' => '2026-09-10', 'start_time' => '09:00', 'end_time' => '10:00', 'status' => 'in_progress',
        ]);

        $this->actingAs($carer)->postJson('/api/v1/incidents', [
            'visit_id' => $visit->id,
            'type' => 'near_miss',
            'severity' => 'medium',
            'description' => 'Rug by the bed nearly tripped John.',
            'immediate_action' => 'Moved the rug.',
        ])
            ->assertCreated()
            ->assertJsonPath('data.visit_id', $visit->id)
            ->assertJsonPath('data.service_user_id', $serviceUser->id)
            ->assertJsonPath('data.type', 'near_miss');

        Notification::assertSentTo($manager, AssignmentNotification::class, fn ($n) => $n->kind === 'concern_flagged');
        Notification::assertNotSentTo($carer, AssignmentNotification::class);
        Notification::assertNotSentTo($coordinator, AssignmentNotification::class);
        Notification::assertNotSentTo($otherManager, AssignmentNotification::class);
    }

    public function test_an_incident_logged_in_the_office_does_not_alert_managers(): void
    {
        Notification::fake();

        $tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'Zimbabwe']);
        $reporter = User::factory()->create(['tenant_id' => $tenant->id]);
        $manager = User::factory()->create(['tenant_id' => $tenant->id]);
        $this->assignRole($manager, $tenant, 'Operations Management');

        $this->actingAs($reporter)->postJson('/api/v1/incidents', [
            'type' => 'safeguarding',
            'severity' => 'high',
            'description' => 'Logged after a phone call.',
        ])->assertCreated();

        Notification::assertNothingSent();
    }

    public function test_a_visit_from_another_tenant_cannot_be_linked(): void
    {
        $tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'Zimbabwe']);
        $otherTenant = Tenant::create(['name' => 'Tenant B', 'slug' => 'tenant-b', 'country' => 'Zimbabwe']);
        $reporter = User::factory()->create(['tenant_id' => $tenant->id]);
        $otherClient = ServiceUser::create(['tenant_id' => $otherTenant->id, 'first_name' => 'Jane', 'last_name' => 'Doe']);
        $otherVisit = Visit::create([
            'tenant_id' => $otherTenant->id, 'service_user_id' => $otherClient->id,
            'visit_date' => '2026-09-10', 'start_time' => '09:00', 'end_time' => '10:00', 'status' => 'scheduled',
        ]);

        $this->actingAs($reporter)->postJson('/api/v1/incidents', [
            'visit_id' => $otherVisit->id,
            'type' => 'concern',
            'severity' => 'low',
            'description' => 'x',
        ])->assertStatus(422)->assertJsonValidationErrors('visit_id');
    }
}
