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

class DoubleUpVisitTest extends TestCase
{
    use RefreshDatabase;

    protected function setUpTenant(): array
    {
        $tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'Zimbabwe']);
        $admin = User::factory()->create(['tenant_id' => $tenant->id]);
        $first = User::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Amy Carer']);
        $second = User::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Ben Carer']);
        $serviceUser = ServiceUser::create(['tenant_id' => $tenant->id, 'first_name' => 'John', 'last_name' => 'Smith']);

        app(PermissionRegistrar::class)->setPermissionsTeamId($tenant->id);
        $admin->assignRole(Role::where(['name' => 'Organization Admin', 'tenant_id' => $tenant->id])->firstOrFail());

        return compact('tenant', 'admin', 'first', 'second', 'serviceUser');
    }

    protected function createDoubleUp(array $ctx, array $overrides = [])
    {
        return $this->actingAs($ctx['admin'])->postJson('/api/v1/visits', [
            'service_user_id' => $ctx['serviceUser']->id,
            'carer_id' => $ctx['first']->id,
            'additional_carer_ids' => [$ctx['second']->id],
            'carers_required' => 2,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '09:45',
            ...$overrides,
        ]);
    }

    public function test_a_double_up_creates_one_linked_place_per_carer(): void
    {
        $ctx = $this->setUpTenant();

        $response = $this->createDoubleUp($ctx)->assertCreated()->assertJsonCount(2, 'data');

        $slots = Visit::orderBy('slot')->get();
        $this->assertCount(2, $slots);
        $this->assertNotNull($slots[0]->group_key);
        $this->assertSame($slots[0]->group_key, $slots[1]->group_key);
        $this->assertSame([1, 2], $slots->pluck('slot')->all());
        $this->assertSame([2, 2], $slots->pluck('carers_required')->all());
        $this->assertSame([$ctx['first']->id, $ctx['second']->id], $slots->pluck('carer_id')->all());

        $response->assertJsonPath('data.0.co_carers.0.carer_name', 'Ben Carer');
    }

    public function test_places_without_a_carer_are_created_unassigned(): void
    {
        $ctx = $this->setUpTenant();

        $this->createDoubleUp($ctx, ['additional_carer_ids' => []])->assertCreated();

        $this->assertSame([$ctx['first']->id, null], Visit::orderBy('slot')->pluck('carer_id')->all());
    }

    public function test_the_same_carer_cannot_fill_two_places(): void
    {
        $ctx = $this->setUpTenant();

        $this->createDoubleUp($ctx, ['additional_carer_ids' => [$ctx['first']->id]])
            ->assertStatus(422)
            ->assertJsonValidationErrors('additional_carer_ids');
    }

    public function test_more_carers_than_places_is_rejected(): void
    {
        $ctx = $this->setUpTenant();

        $this->createDoubleUp($ctx, ['carers_required' => 1])
            ->assertStatus(422)
            ->assertJsonValidationErrors('additional_carer_ids');
    }

    public function test_rescheduling_one_place_moves_the_whole_call(): void
    {
        $ctx = $this->setUpTenant();
        $this->createDoubleUp($ctx)->assertCreated();
        $first = Visit::where('slot', 1)->first();

        $this->actingAs($ctx['admin'])->patchJson("/api/v1/visits/{$first->id}", [
            'start_time' => '10:00',
            'end_time' => '10:45',
        ])->assertOk();

        $this->assertSame(['10:00', '10:00'], Visit::orderBy('slot')->get()->map(fn ($v) => substr($v->start_time, 0, 5))->all());
    }

    public function test_a_carer_already_on_the_call_cannot_take_its_other_place(): void
    {
        $ctx = $this->setUpTenant();
        $this->createDoubleUp($ctx, ['additional_carer_ids' => []])->assertCreated();
        $open = Visit::where('slot', 2)->first();

        $this->actingAs($ctx['admin'])->patchJson("/api/v1/visits/{$open->id}", ['carer_id' => $ctx['first']->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors('carer_id');
    }

    public function test_cancelling_a_double_up_cancels_every_place(): void
    {
        $ctx = $this->setUpTenant();
        $this->createDoubleUp($ctx)->assertCreated();
        $first = Visit::where('slot', 1)->first();

        $this->actingAs($ctx['admin'])->postJson("/api/v1/visits/{$first->id}/cancel", [
            'reason' => 'Emergency hospital admission',
            'charge' => false,
        ])->assertOk();

        $this->assertSame(['cancelled', 'cancelled'], Visit::orderBy('slot')->pluck('status')->all());
    }

    public function test_recurring_double_ups_get_a_separate_group_per_day(): void
    {
        $ctx = $this->setUpTenant();

        $this->createDoubleUp($ctx, [
            'visit_date' => '2026-09-07', // Monday
            'recurrence' => ['weekdays' => [1, 2], 'until' => '2026-09-08'],
        ])->assertCreated()->assertJsonCount(4, 'data');

        $this->assertSame(2, Visit::distinct()->count('group_key'));
    }
}
