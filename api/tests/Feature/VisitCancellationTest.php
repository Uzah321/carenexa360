<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\Visits\Models\Visit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

class VisitCancellationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUpTenant(): array
    {
        $tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'Zimbabwe']);
        $admin = User::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Office Admin']);
        $carer = User::factory()->create(['tenant_id' => $tenant->id]);
        $serviceUser = ServiceUser::create(['tenant_id' => $tenant->id, 'first_name' => 'John', 'last_name' => 'Smith']);

        app(PermissionRegistrar::class)->setPermissionsTeamId($tenant->id);
        $admin->assignRole(Role::where(['name' => 'Organization Admin', 'tenant_id' => $tenant->id])->firstOrFail());

        $visit = Visit::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '10:00',
            'status' => 'scheduled',
        ]);

        return compact('tenant', 'admin', 'carer', 'serviceUser', 'visit');
    }

    public function test_cancelling_with_charge_records_reason_notes_and_the_charge_percentage(): void
    {
        ['tenant' => $tenant, 'admin' => $admin, 'visit' => $visit] = $this->setUpTenant();
        $tenant->update(['settings' => ['cancellation_charge_percent' => 50]]);

        $this->actingAs($admin)->postJson("/api/v1/visits/{$visit->id}/cancel", [
            'reason' => 'Cancellation – without correct notice',
            'notes' => 'Daughter rang at 08:45.',
            'charge' => true,
        ])
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.cancellation_reason', 'Cancellation – without correct notice')
            ->assertJsonPath('data.cancellation_notes', 'Daughter rang at 08:45.')
            ->assertJsonPath('data.cancellation_charge_percent', 50)
            ->assertJsonPath('data.cancelled_by_name', 'Office Admin');
    }

    public function test_cancelling_without_charge_records_zero_percent(): void
    {
        ['admin' => $admin, 'visit' => $visit] = $this->setUpTenant();

        $this->actingAs($admin)->postJson("/api/v1/visits/{$visit->id}/cancel", [
            'reason' => 'Emergency hospital admission',
            'charge' => false,
        ])->assertOk()->assertJsonPath('data.cancellation_charge_percent', 0);
    }

    public function test_a_reason_and_charge_choice_are_required(): void
    {
        ['admin' => $admin, 'visit' => $visit] = $this->setUpTenant();

        $this->actingAs($admin)->postJson("/api/v1/visits/{$visit->id}/cancel", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['reason', 'charge']);
    }

    public function test_a_carer_cannot_cancel_a_visit(): void
    {
        ['carer' => $carer, 'visit' => $visit] = $this->setUpTenant();

        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/cancel", [
            'reason' => 'No reply',
            'charge' => false,
        ])->assertForbidden();

        $this->assertSame('scheduled', $visit->fresh()->status);
    }

    public function test_a_completed_visit_cannot_be_cancelled(): void
    {
        ['admin' => $admin, 'visit' => $visit] = $this->setUpTenant();
        $visit->update(['status' => 'completed']);

        $this->actingAs($admin)->postJson("/api/v1/visits/{$visit->id}/cancel", [
            'reason' => 'No reply',
            'charge' => false,
        ])->assertStatus(422)->assertJsonValidationErrors('status');
    }

    public function test_a_visit_cannot_be_cancelled_through_a_plain_status_update(): void
    {
        ['admin' => $admin, 'visit' => $visit] = $this->setUpTenant();

        $this->actingAs($admin)->patchJson("/api/v1/visits/{$visit->id}", ['status' => 'cancelled'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('status');
    }

    public function test_reinstating_a_cancelled_visit_clears_its_cancellation(): void
    {
        ['admin' => $admin, 'visit' => $visit] = $this->setUpTenant();
        $this->actingAs($admin)->postJson("/api/v1/visits/{$visit->id}/cancel", ['reason' => 'No reply', 'charge' => true])->assertOk();

        $this->actingAs($admin)->patchJson("/api/v1/visits/{$visit->id}", ['status' => 'scheduled'])
            ->assertOk()
            ->assertJsonPath('data.status', 'scheduled')
            ->assertJsonPath('data.cancellation_reason', null)
            ->assertJsonPath('data.cancellation_charge_percent', null);
    }

    public function test_a_cancelled_visit_no_longer_blocks_the_carers_time(): void
    {
        ['admin' => $admin, 'carer' => $carer, 'serviceUser' => $serviceUser, 'visit' => $visit] = $this->setUpTenant();
        $this->actingAs($admin)->postJson("/api/v1/visits/{$visit->id}/cancel", ['reason' => 'No reply', 'charge' => false])->assertOk();

        $this->actingAs($admin)->postJson('/api/v1/visits', [
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:15',
            'end_time' => '09:45',
        ])->assertCreated();
    }

    public function test_invoices_bill_chargeable_cancellations_at_their_percentage_and_skip_free_ones(): void
    {
        ['tenant' => $tenant, 'admin' => $admin, 'serviceUser' => $serviceUser, 'visit' => $charged] = $this->setUpTenant();
        $tenant->update(['settings' => ['cancellation_charge_percent' => 50]]);

        $free = Visit::create([
            'tenant_id' => $tenant->id, 'service_user_id' => $serviceUser->id,
            'visit_date' => '2026-09-11', 'start_time' => '09:00', 'end_time' => '10:00', 'status' => 'scheduled',
        ]);

        $this->actingAs($admin)->postJson("/api/v1/visits/{$charged->id}/cancel", ['reason' => 'No reply', 'charge' => true])->assertOk();
        $this->actingAs($admin)->postJson("/api/v1/visits/{$free->id}/cancel", ['reason' => 'Respite', 'charge' => false])->assertOk();

        // 1 planned hour × 50% × £20 = £10, and nothing for the free cancellation.
        $this->actingAs($admin)->postJson('/api/v1/invoices/generate', [
            'service_user_id' => $serviceUser->id,
            'period_start' => '2026-09-01',
            'period_end' => '2026-09-30',
            'hourly_rate' => 20,
        ])
            ->assertCreated()
            ->assertJsonCount(1, 'data.line_items')
            ->assertJsonPath('data.total', '10.00');
    }
}
