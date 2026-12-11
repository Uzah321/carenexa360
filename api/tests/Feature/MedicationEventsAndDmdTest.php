<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Medications\Models\DmdProduct;
use App\Modules\Medications\Models\Medication;
use App\Modules\Medications\Models\MedicationAdministration;
use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Support\Time\TenantClock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class MedicationEventsAndDmdTest extends TestCase
{
    use RefreshDatabase;

    private function makeClient(): array
    {
        $tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'United Kingdom']);
        $user = User::factory()->withRoles('Manager')->create(['tenant_id' => $tenant->id]);
        $client = ServiceUser::create(['tenant_id' => $tenant->id, 'first_name' => 'Sam', 'last_name' => 'Taylor']);

        return compact('tenant', 'user', 'client');
    }

    // ---- Daily events -------------------------------------------------------

    public function test_a_day_lists_every_scheduled_dose_with_what_was_recorded(): void
    {
        ['tenant' => $tenant, 'user' => $user, 'client' => $client] = $this->makeClient();
        $date = '2026-12-01';

        $metformin = Medication::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $client->id,
            'name' => 'Metformin 500mg tablets',
            'dose' => '1 tablet',
            'frequency' => 'Three times a day',
            'schedule' => ['08:00', '13:00', '18:00'],
            'start_date' => '2026-11-01',
            'status' => 'active',
        ]);
        $paracetamol = Medication::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $client->id,
            'name' => 'Paracetamol 500mg tablets',
            'dose' => '2 tablets',
            'frequency' => 'When required',
            'start_date' => '2026-11-01',
            'is_prn' => true,
            'status' => 'active',
        ]);
        // Starts after the day being looked at, so it isn't due that day.
        Medication::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $client->id,
            'name' => 'Sertraline 50mg tablets',
            'dose' => '1 tablet',
            'frequency' => 'Once a day',
            'schedule' => ['09:00'],
            'start_date' => '2026-12-05',
            'status' => 'active',
        ]);

        $at = fn (string $time) => TenantClock::wallClock($tenant->id, $date, $time)->utc();
        MedicationAdministration::create([
            'tenant_id' => $tenant->id, 'medication_id' => $metformin->id, 'status' => 'administered',
            'scheduled_time' => '08:00', 'administered_at' => $at('08:10'), 'administered_by' => $user->id,
        ]);
        MedicationAdministration::create([
            'tenant_id' => $tenant->id, 'medication_id' => $metformin->id, 'status' => 'not_given',
            'not_given_reason' => 'refused', 'scheduled_time' => '13:00', 'administered_at' => $at('13:05'), 'administered_by' => $user->id,
        ]);
        MedicationAdministration::create([
            'tenant_id' => $tenant->id, 'medication_id' => $paracetamol->id, 'status' => 'prn',
            'administered_at' => $at('15:30'), 'administered_by' => $user->id,
        ]);
        // The day before — not part of this day.
        MedicationAdministration::create([
            'tenant_id' => $tenant->id, 'medication_id' => $metformin->id, 'status' => 'administered',
            'scheduled_time' => '18:00', 'administered_at' => TenantClock::wallClock($tenant->id, '2026-11-30', '18:00')->utc(), 'administered_by' => $user->id,
        ]);

        $response = $this->actingAs($user)->getJson("/api/v1/service-users/{$client->id}/medication-events?date={$date}")->assertOk();

        $events = collect($response->json('events'));
        $this->assertSame(['08:00', '13:00', '15:30', '18:00'], $events->pluck('time')->all());
        $this->assertSame(['administered', 'not_given', 'prn', 'not_recorded'], $events->pluck('status')->all());
        $this->assertSame('refused', $events[1]['not_given_reason']);
        $this->assertFalse($events[2]['scheduled']);
        $this->assertSame($user->name, $events[0]['recorded_by']);
        $this->assertSame(['given' => 2, 'not_given' => 1, 'missed' => 0, 'outstanding' => 1, 'upcoming' => 0], $response->json('summary'));
    }

    public function test_another_organisation_cannot_see_the_days_events(): void
    {
        ['client' => $client] = $this->makeClient();
        $other = Tenant::create(['name' => 'Tenant B', 'slug' => 'tenant-b', 'country' => 'United Kingdom']);
        $outsider = User::factory()->withRoles('Manager')->create(['tenant_id' => $other->id]);

        $response = $this->actingAs($outsider)->getJson("/api/v1/service-users/{$client->id}/medication-events");
        $this->assertContains($response->status(), [403, 404]);
    }

    // ---- dm+d -----------------------------------------------------------------

    public function test_dmd_imports_valid_products_and_drops_ones_no_longer_released(): void
    {
        DmdProduct::create(['dmd_id' => '999', 'type' => 'vmp', 'name' => 'Discontinued product']);
        DmdProduct::query()->update(['updated_at' => now()->subDay()]);

        $this->artisan('dmd:import', ['path' => base_path('tests/Fixtures/dmd')])
            ->expectsOutputToContain('Loaded 2 generic products (VMPs) and 1 supplier products (AMPs); removed 1')
            ->assertSuccessful();

        $this->assertSame(3, DmdProduct::count());
        $this->assertDatabaseMissing('dmd_products', ['name' => 'Withdrawn 10mg tablets']);
        $this->assertDatabaseHas('dmd_products', ['dmd_id' => '3428911000001106', 'type' => 'amp', 'vmp_id' => '42109611000001109']);

        // Re-importing the same release changes nothing.
        $this->artisan('dmd:import', ['path' => base_path('tests/Fixtures/dmd')])->assertSuccessful();
        $this->assertSame(3, DmdProduct::count());
    }

    public function test_the_import_explains_a_wrong_folder(): void
    {
        $empty = sys_get_temp_dir().'/dmd-empty-'.uniqid();
        mkdir($empty);

        try {
            $this->artisan('dmd:import', ['path' => $empty])
                ->expectsOutputToContain('No f_vmp2_*.xml file')
                ->assertFailed();
        } finally {
            rmdir($empty);
        }
    }

    public function test_medicine_search_finds_generic_products_first(): void
    {
        ['user' => $user] = $this->makeClient();

        $this->actingAs($user)->getJson('/api/v1/medicines/search?q=para')
            ->assertOk()
            ->assertJsonPath('available', false)
            ->assertJsonCount(0, 'data');

        $this->artisan('dmd:import', ['path' => base_path('tests/Fixtures/dmd')])->assertSuccessful();

        $this->actingAs($user)->getJson('/api/v1/medicines/search?q=500 tab')
            ->assertOk()
            ->assertJsonPath('available', true)
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.type', 'vmp');

        $this->actingAs($user)->getJson('/api/v1/medicines/search?q=panadol')
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.description', 'Panadol 500mg tablets (Haleon UK Trading Ltd)');

        // Searching by the supplier's name works too.
        $this->actingAs($user)->getJson('/api/v1/medicines/search?q=haleon')->assertJsonCount(1, 'data');
    }

    public function test_a_medication_can_carry_its_dmd_code(): void
    {
        ['user' => $user, 'client' => $client] = $this->makeClient();
        $this->artisan('dmd:import', ['path' => base_path('tests/Fixtures/dmd')])->assertSuccessful();

        $base = ['name' => 'Paracetamol 500mg tablets', 'dose' => '2 tablets', 'route' => 'oral', 'frequency' => 'Four times a day', 'start_date' => '2026-12-01'];

        $this->actingAs($user)->postJson("/api/v1/service-users/{$client->id}/medications", [...$base, 'dmd_code' => '42109611000001109'])
            ->assertCreated()
            ->assertJsonPath('data.dmd_code', '42109611000001109');

        $this->actingAs($user)->postJson("/api/v1/service-users/{$client->id}/medications", [...$base, 'dmd_code' => '123'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('dmd_code');
    }
}
