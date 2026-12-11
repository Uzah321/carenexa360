<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\Tracking\Models\DutyPeriod;
use App\Modules\Visits\Models\Visit;
use App\Modules\Visits\Models\VisitOverrideCode;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class VisitCheckInTest extends TestCase
{
    use RefreshDatabase;

    // Client address vs. a point ~3m away (inside the 100m geofence) and
    // ~500m away (outside), precomputed via the same Haversine formula the
    // controller uses.
    protected const CLIENT_LAT = -17.8252000;

    protected const CLIENT_LNG = 31.0335000;

    protected const NEARBY_LAT = -17.8252300;

    protected const FAR_LAT = -17.8297000;

    protected function makeVisit(): array
    {
        $tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'Zimbabwe']);
        $carer = User::factory()->create(['tenant_id' => $tenant->id]);
        // Visit check-in requires the carer to already be on duty (see
        // VisitCheckInController::assertOnDuty) — open a duty period so these
        // tests exercise the geofence logic rather than getting rejected earlier.
        DutyPeriod::create([
            'tenant_id' => $tenant->id,
            'user_id' => $carer->id,
            'started_at' => now()->subHour(),
            'start_lat' => self::CLIENT_LAT,
            'start_lng' => self::CLIENT_LNG,
        ]);
        $serviceUser = ServiceUser::create([
            'tenant_id' => $tenant->id,
            'first_name' => 'John',
            'last_name' => 'Smith',
            'latitude' => self::CLIENT_LAT,
            'longitude' => self::CLIENT_LNG,
        ]);
        $visit = Visit::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '09:30',
        ]);

        return compact('tenant', 'carer', 'serviceUser', 'visit');
    }

    public function test_check_in_succeeds_within_the_geofence(): void
    {
        ['carer' => $carer, 'visit' => $visit] = $this->makeVisit();

        $response = $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [
            'latitude' => self::NEARBY_LAT,
            'longitude' => self::CLIENT_LNG,
            'accuracy' => 10,
        ]);

        $response->assertOk()->assertJsonPath('data.status', 'in_progress');
        $this->assertNotNull($visit->fresh()->check_in_at);
    }

    public function test_check_in_fails_outside_the_geofence_without_override(): void
    {
        ['carer' => $carer, 'visit' => $visit] = $this->makeVisit();

        $response = $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [
            'latitude' => self::FAR_LAT,
            'longitude' => self::CLIENT_LNG,
            'accuracy' => 10,
        ]);

        $response->assertUnprocessable()->assertJsonValidationErrors('latitude');
        $this->assertNull($visit->fresh()->check_in_at);
    }

    public function test_a_carer_cannot_check_in_outside_the_zone_by_typing_a_reason(): void
    {
        ['carer' => $carer, 'visit' => $visit] = $this->makeVisit();

        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [
            'latitude' => self::FAR_LAT,
            'longitude' => self::CLIENT_LNG,
            'accuracy' => 10,
            'override_reason' => 'GPS signal was inaccurate near the building entrance.',
        ])->assertUnprocessable()->assertJsonValidationErrors('latitude');

        $this->assertNull($visit->fresh()->check_in_at);
    }

    public function test_a_wider_configured_geofence_radius_allows_a_check_in_that_would_otherwise_fail(): void
    {
        ['tenant' => $tenant, 'carer' => $carer, 'visit' => $visit] = $this->makeVisit();
        $tenant->update(['settings' => ['geofence_radius_meters' => 600]]);

        $response = $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [
            'latitude' => self::FAR_LAT,
            'longitude' => self::CLIENT_LNG,
            'accuracy' => 10,
        ]);

        $response->assertOk();
        $this->assertNotNull($visit->fresh()->check_in_at);
    }

    public function test_check_out_completes_the_visit(): void
    {
        ['carer' => $carer, 'visit' => $visit] = $this->makeVisit();

        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [
            'latitude' => self::NEARBY_LAT,
            'longitude' => self::CLIENT_LNG,
        ])->assertOk();

        $response = $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-out", [
            'latitude' => self::NEARBY_LAT,
            'longitude' => self::CLIENT_LNG,
        ]);

        $response->assertOk()->assertJsonPath('data.status', 'completed');
        $this->assertNotNull($visit->fresh()->check_out_at);
    }

    private function issueCode(User $office, Visit $visit, string $reason = 'No signal at the property'): string
    {
        return $this->actingAs($office)
            ->postJson("/api/v1/visits/{$visit->id}/override-codes", ['reason' => $reason])
            ->assertCreated()
            ->json('data.code');
    }

    private function office(Tenant $tenant): User
    {
        return User::factory()->withRoles('Manager')->create(['tenant_id' => $tenant->id, 'name' => 'Office Olivia']);
    }

    public function test_an_office_override_code_lets_the_carer_check_in_and_out_outside_the_zone(): void
    {
        ['tenant' => $tenant, 'carer' => $carer, 'visit' => $visit] = $this->makeVisit();
        $office = $this->office($tenant);
        $code = $this->issueCode($office, $visit);
        $this->assertMatchesRegularExpression('/^\d{6}$/', $code);

        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [
            'latitude' => self::FAR_LAT,
            'longitude' => self::CLIENT_LNG,
            // Read out over the phone with a space in it.
            'override_code' => substr($code, 0, 3).' '.substr($code, 3),
        ])->assertOk();

        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-out", [
            'latitude' => self::FAR_LAT,
            'longitude' => self::CLIENT_LNG,
            'override_code' => $code,
        ])->assertOk()->assertJsonPath('data.status', 'completed');

        $visit->refresh();
        $this->assertSame($office->id, $visit->overridden_by);
        $this->assertStringContainsString('Office Olivia', $visit->override_reason);
        $this->assertStringContainsString('No signal at the property', $visit->override_reason);
        $this->assertSame($office->id, $visit->check_out_overridden_by);
        $this->assertNotNull($visit->check_out_override_reason);
    }

    public function test_an_override_code_works_without_any_location(): void
    {
        ['tenant' => $tenant, 'carer' => $carer, 'visit' => $visit] = $this->makeVisit();
        $code = $this->issueCode($this->office($tenant), $visit);

        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [
            'override_code' => $code,
        ])->assertOk();

        $this->assertNull($visit->fresh()->check_in_lat);
        $this->assertNotNull($visit->fresh()->override_reason);
    }

    public function test_without_a_location_or_a_code_the_carer_is_told_to_call_the_office(): void
    {
        ['carer' => $carer, 'visit' => $visit] = $this->makeVisit();

        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('latitude');
    }

    public function test_a_code_can_only_check_in_once(): void
    {
        ['tenant' => $tenant, 'carer' => $carer, 'visit' => $visit] = $this->makeVisit();
        $code = $this->issueCode($this->office($tenant), $visit);
        $payload = ['latitude' => self::FAR_LAT, 'longitude' => self::CLIENT_LNG, 'override_code' => $code];

        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", $payload)->assertOk();
        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", $payload)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('override_code');
    }

    public function test_wrong_guesses_are_counted_and_lock_the_code(): void
    {
        ['tenant' => $tenant, 'carer' => $carer, 'visit' => $visit] = $this->makeVisit();
        $code = $this->issueCode($this->office($tenant), $visit);
        $wrong = $code === '000000' ? '111111' : '000000';

        for ($i = 0; $i < VisitOverrideCode::MAX_FAILED_ATTEMPTS; $i++) {
            $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [
                'latitude' => self::FAR_LAT,
                'longitude' => self::CLIENT_LNG,
                'override_code' => $wrong,
            ])->assertUnprocessable()->assertJsonValidationErrors('override_code');
        }

        // Even the right code no longer works.
        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [
            'latitude' => self::FAR_LAT,
            'longitude' => self::CLIENT_LNG,
            'override_code' => $code,
        ])->assertUnprocessable()->assertJsonValidationErrors('override_code');

        $this->assertNull($visit->fresh()->check_in_at);
    }

    public function test_an_expired_code_is_refused(): void
    {
        ['tenant' => $tenant, 'carer' => $carer, 'visit' => $visit] = $this->makeVisit();
        $code = $this->issueCode($this->office($tenant), $visit);
        VisitOverrideCode::query()->update(['expires_at' => now()->subMinute()]);

        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [
            'latitude' => self::FAR_LAT,
            'longitude' => self::CLIENT_LNG,
            'override_code' => $code,
        ])->assertUnprocessable()->assertJsonValidationErrors('override_code');
    }

    public function test_a_new_code_replaces_the_previous_one(): void
    {
        ['tenant' => $tenant, 'carer' => $carer, 'visit' => $visit] = $this->makeVisit();
        $office = $this->office($tenant);
        $first = $this->issueCode($office, $visit);
        $second = $this->issueCode($office, $visit);

        if ($first !== $second) {
            $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [
                'latitude' => self::FAR_LAT,
                'longitude' => self::CLIENT_LNG,
                'override_code' => $first,
            ])->assertUnprocessable();
        }

        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [
            'latitude' => self::FAR_LAT,
            'longitude' => self::CLIENT_LNG,
            'override_code' => $second,
        ])->assertOk();
    }

    public function test_a_code_for_another_visit_is_refused(): void
    {
        ['tenant' => $tenant, 'carer' => $carer, 'serviceUser' => $serviceUser, 'visit' => $visit] = $this->makeVisit();
        $other = Visit::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $serviceUser->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '12:00',
            'end_time' => '12:30',
        ]);
        $code = $this->issueCode($this->office($tenant), $other);

        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [
            'latitude' => self::FAR_LAT,
            'longitude' => self::CLIENT_LNG,
            'override_code' => $code,
        ])->assertUnprocessable()->assertJsonValidationErrors('override_code');
    }

    public function test_carers_cannot_issue_override_codes_and_nobody_issues_one_for_their_own_visit(): void
    {
        ['tenant' => $tenant, 'carer' => $carer, 'serviceUser' => $serviceUser, 'visit' => $visit] = $this->makeVisit();
        $manager = $this->office($tenant);
        $managersOwnVisit = Visit::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $serviceUser->id,
            'carer_id' => $manager->id,
            'visit_date' => '2026-09-10',
            'start_time' => '15:00',
            'end_time' => '15:30',
        ]);

        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/override-codes", ['reason' => 'x'])->assertForbidden();
        $this->actingAs($manager)->postJson("/api/v1/visits/{$managersOwnVisit->id}/override-codes", ['reason' => 'x'])->assertForbidden();
        $this->assertSame(0, VisitOverrideCode::count());
    }

    public function test_the_code_is_never_stored_or_audited_in_plain_text(): void
    {
        ['tenant' => $tenant, 'visit' => $visit] = $this->makeVisit();
        $code = $this->issueCode($this->office($tenant), $visit);

        $stored = VisitOverrideCode::first();
        $this->assertNotSame($code, $stored->code_hash);
        $audit = AuditLog::where('auditable_type', VisitOverrideCode::class)->first();
        $this->assertNotNull($audit);
        $this->assertArrayNotHasKey('code_hash', $audit->new_values ?? []);
    }

    public function test_office_staff_recording_a_check_in_for_a_carer_give_a_reason_instead_of_a_code(): void
    {
        ['tenant' => $tenant, 'visit' => $visit] = $this->makeVisit();
        $office = $this->office($tenant);

        $this->actingAs($office)->postJson("/api/v1/visits/{$visit->id}/check-in", [
            'latitude' => self::FAR_LAT,
            'longitude' => self::CLIENT_LNG,
        ])->assertUnprocessable()->assertJsonValidationErrors('override_reason');

        $this->actingAs($office)->postJson("/api/v1/visits/{$visit->id}/check-in", [
            'override_reason' => 'Carer phoned in; app would not load.',
        ])->assertOk();

        $this->assertSame($office->id, $visit->fresh()->overridden_by);
    }

    public function test_the_clients_own_zone_takes_precedence_over_the_organisation_setting(): void
    {
        ['tenant' => $tenant, 'carer' => $carer, 'serviceUser' => $serviceUser, 'visit' => $visit] = $this->makeVisit();
        // The organisation allows 600m, but this client's zone is tighter.
        $tenant->update(['settings' => ['geofence_radius_meters' => 600]]);
        $serviceUser->update(['geofence_radius_meters' => 50]);

        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [
            'latitude' => self::FAR_LAT,
            'longitude' => self::CLIENT_LNG,
        ])->assertUnprocessable()->assertJsonValidationErrors('latitude');

        $serviceUser->update(['geofence_radius_meters' => 600]);
        $tenant->update(['settings' => ['geofence_radius_meters' => 50]]);

        $this->actingAs($carer)->postJson("/api/v1/visits/{$visit->id}/check-in", [
            'latitude' => self::FAR_LAT,
            'longitude' => self::CLIENT_LNG,
        ])->assertOk();
    }
}
