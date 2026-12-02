<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\CareNotes\Models\CareNote;
use App\Modules\Incidents\Models\Incident;
use App\Modules\Medications\Models\Medication;
use App\Modules\Medications\Models\MedicationAdministration;
use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\Visits\Models\Visit;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

class VisitAuditReportsTest extends TestCase
{
    use RefreshDatabase;

    private Tenant $tenant;

    private User $manager;

    private User $carer;

    private ServiceUser $client;

    protected function setUp(): void
    {
        parent::setUp();

        $this->tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'Zimbabwe']);
        $this->manager = User::factory()->create(['tenant_id' => $this->tenant->id]);
        app(PermissionRegistrar::class)->setPermissionsTeamId($this->tenant->id);
        $this->manager->assignRole(Role::where(['name' => 'Operations Management', 'tenant_id' => $this->tenant->id])->firstOrFail());

        $this->carer = User::factory()->create(['tenant_id' => $this->tenant->id, 'name' => 'Amy Carer']);
        $this->client = ServiceUser::create([
            'tenant_id' => $this->tenant->id, 'first_name' => 'John', 'last_name' => 'Smith',
            'latitude' => -17.8292, 'longitude' => 31.0522,
        ]);
    }

    private function visit(array $attributes = []): Visit
    {
        return Visit::create([
            'tenant_id' => $this->tenant->id,
            'service_user_id' => $this->client->id,
            'carer_id' => $this->carer->id,
            'visit_date' => '2026-06-15',
            'start_time' => '09:00',
            'end_time' => '10:00',
            'status' => 'completed',
            ...$attributes,
        ]);
    }

    /** A check-in/out at the client's door with a good GPS fix. */
    private function atDoor(string $end, string $time): array
    {
        return [
            "check_{$end}_at" => Carbon::parse("2026-06-15 {$time}", 'UTC'),
            "check_{$end}_lat" => -17.8292,
            "check_{$end}_lng" => 31.0522,
            "check_{$end}_accuracy" => 10,
        ];
    }

    private function report(string $key)
    {
        return $this->actingAs($this->manager)->getJson("/api/v1/reports/generate?key={$key}&from=2026-06-01&to=2026-06-30");
    }

    private function issues($response): array
    {
        return collect($response->json('rows'))->pluck('issue')->all();
    }

    public function test_a_clean_visit_is_not_on_the_spoof_report(): void
    {
        $this->visit([...$this->atDoor('in', '09:02'), ...$this->atDoor('out', '10:00')]);

        $this->report('spoof_report')->assertOk()->assertJsonCount(0, 'rows');
    }

    public function test_the_spoof_report_flags_late_starts_late_completions_and_short_visits(): void
    {
        $this->visit([...$this->atDoor('in', '09:30'), ...$this->atDoor('out', '09:40')]); // late, 10 of 60 mins
        $this->visit(['start_time' => '12:00', 'end_time' => '12:30', ...$this->atDoor('in', '12:00'), ...$this->atDoor('out', '12:55')]); // finished late

        $issues = $this->issues($this->report('spoof_report')->assertOk());

        $this->assertContains('Late start', $issues);
        $this->assertContains('Short visit', $issues);
        $this->assertContains('Late completion', $issues);
    }

    public function test_the_spoof_report_flags_location_problems(): void
    {
        $this->visit([
            ...$this->atDoor('in', '09:00'),
            ...$this->atDoor('out', '10:00'),
            'check_in_lat' => -17.8400, // ~1.2 km away
            'override_reason' => 'Phone GPS jumping',
            'check_out_accuracy' => 450,
        ]);
        $this->visit(['start_time' => '14:00', 'end_time' => '15:00', 'check_in_at' => Carbon::parse('2026-06-15 14:00', 'UTC'), 'check_out_at' => Carbon::parse('2026-06-15 15:00', 'UTC')]);

        $rows = collect($this->report('spoof_report')->assertOk()->json('rows'))->where('issue', 'Location');
        $details = $rows->pluck('detail')->implode(' | ');

        $this->assertStringContainsString("from the client's address at check-in", $details);
        $this->assertStringContainsString('Override reason: Phone GPS jumping', $details);
        $this->assertStringContainsString('Poor GPS fix at check-out', $details);
        $this->assertStringContainsString('No location recorded at check-in', $details);
    }

    public function test_the_spoof_report_flags_completed_visits_without_a_check_in(): void
    {
        $this->visit();

        $this->assertSame(['No check-in'], $this->issues($this->report('spoof_report')->assertOk()));
    }

    public function test_the_spoof_report_flags_double_ups_completed_by_fewer_carers_than_required(): void
    {
        $call = (string) Str::uuid();
        $this->visit(['group_key' => $call, 'carers_required' => 2, 'slot' => 1, ...$this->atDoor('in', '09:00'), ...$this->atDoor('out', '10:00')]);
        $this->visit(['group_key' => $call, 'carers_required' => 2, 'slot' => 2, 'carer_id' => null, 'status' => 'missed']);

        $rows = collect($this->report('spoof_report')->assertOk()->json('rows'))->where('issue', 'Fewer carers than required');

        $this->assertCount(1, $rows);
        $this->assertStringContainsString('1 of 2 carers completed the call', $rows->first()['detail']);
    }

    public function test_visit_detail_period_shows_planned_vs_actual_and_chargeable_hours(): void
    {
        $this->visit([...$this->atDoor('in', '09:05'), ...$this->atDoor('out', '09:50')]);
        $this->visit([
            'visit_date' => '2026-06-16', 'status' => 'cancelled',
            'cancellation_reason' => 'No reply', 'cancellation_charge_percent' => 50,
        ]);

        $rows = $this->report('visit_detail_period')->assertOk()->json('rows');

        $this->assertSame(60, $rows[0]['planned_mins']);
        $this->assertSame('09:05', $rows[0]['actual_in']);
        $this->assertSame(45, $rows[0]['actual_mins']);
        $this->assertSame(-15, $rows[0]['variance']);
        $this->assertEquals(0.75, $rows[0]['chargeable_hours']);

        $this->assertEquals(0.5, $rows[1]['chargeable_hours']);
        $this->assertSame('No reply — charge 50%', $rows[1]['cancellation']);
    }

    public function test_cancelled_visits_show_reason_notes_and_charge(): void
    {
        $this->visit([
            'status' => 'cancelled', 'cancellation_reason' => 'Door-stop refusal',
            'cancellation_notes' => 'Client said not today.', 'cancellation_charge_percent' => 0,
        ]);

        $this->report('cancelled_visits')->assertOk()
            ->assertJsonPath('rows.0.reason', 'Door-stop refusal')
            ->assertJsonPath('rows.0.notes', 'Client said not today.')
            ->assertJsonPath('rows.0.charge', 'No charge');
    }

    public function test_carer_notes_history_includes_visit_notes_and_care_notes(): void
    {
        $visit = $this->visit(['notes' => 'John was in good spirits.']);
        $note = CareNote::create([
            'tenant_id' => $this->tenant->id, 'service_user_id' => $this->client->id, 'visit_id' => $visit->id,
            'author_id' => $this->carer->id, 'caption' => 'Ate all of his lunch.', 'audio_path' => 'care-notes/lunch.webm',
        ]);
        $note->forceFill(['created_at' => Carbon::parse('2026-06-15 12:00', 'UTC')])->save();

        $notes = collect($this->report('carer_notes_history')->assertOk()->json('rows'))->pluck('note')->all();

        $this->assertContains('John was in good spirits.', $notes);
        $this->assertContains('Ate all of his lunch.', $notes);
    }

    public function test_emar_report_includes_the_administration_notes(): void
    {
        $medication = Medication::create([
            'tenant_id' => $this->tenant->id, 'service_user_id' => $this->client->id, 'name' => 'Paracetamol', 'dose' => '500mg',
            'start_date' => '2026-06-01',
        ]);
        MedicationAdministration::create([
            'tenant_id' => $this->tenant->id, 'medication_id' => $medication->id, 'status' => 'not_given',
            'not_given_reason' => 'refused', 'notes' => 'Said he felt sick.',
            'administered_at' => Carbon::parse('2026-06-15 09:10', 'UTC'),
        ]);

        $this->report('emar_administration')->assertOk()
            ->assertJsonPath('rows.0.notes', 'Said he felt sick.')
            ->assertJsonPath('rows.0.reason', 'refused');
    }

    public function test_incident_reports_say_what_happened_and_whether_it_was_raised_during_a_visit(): void
    {
        $visit = $this->visit();
        $incident = Incident::create([
            'tenant_id' => $this->tenant->id, 'service_user_id' => $this->client->id, 'visit_id' => $visit->id,
            'type' => 'fall', 'severity' => 'high', 'status' => 'reported', 'reported_by' => $this->carer->id,
            'description' => 'Found on the floor.', 'immediate_action' => 'Called 111.',
        ]);
        $incident->forceFill(['created_at' => Carbon::parse('2026-06-15 09:30', 'UTC')])->save();

        $this->report('all_incidents')->assertOk()
            ->assertJsonPath('rows.0.description', 'Found on the floor.')
            ->assertJsonPath('rows.0.action', 'Called 111.')
            ->assertJsonPath('rows.0.reported_by', 'Amy Carer')
            ->assertJsonPath('rows.0.source', 'During a visit');
    }
}
