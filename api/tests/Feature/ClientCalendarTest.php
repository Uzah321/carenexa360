<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\Visits\Models\Visit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** A client's own calendar, and that it and the central Schedule are the same visits. */
class ClientCalendarTest extends TestCase
{
    use RefreshDatabase;

    private Tenant $tenant;

    private User $manager;

    private User $carer;

    private ServiceUser $client;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-12-16 10:00:00');
        $this->tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'United Kingdom', 'timezone' => 'Europe/London']);
        $this->manager = User::factory()->withRoles('Manager')->create(['tenant_id' => $this->tenant->id]);
        $this->carer = User::factory()->withRoles('Carer / Domestic')->create(['tenant_id' => $this->tenant->id, 'name' => 'Casey Carer']);
        $this->client = ServiceUser::create(['tenant_id' => $this->tenant->id, 'first_name' => 'Sam', 'last_name' => 'Taylor']);
    }

    private function book(array $overrides = [])
    {
        return $this->actingAs($this->manager)->postJson('/api/v1/visits', [
            'service_user_id' => $this->client->id,
            'title' => 'Personal care',
            'visit_date' => '2026-12-17',
            'start_time' => '08:00',
            'end_time' => '09:00',
            ...$overrides,
        ]);
    }

    private function calendar(string $from = '2026-12-01', string $to = '2026-12-31')
    {
        return $this->actingAs($this->manager)->getJson("/api/v1/service-users/{$this->client->id}/visits/calendar?from={$from}&to={$to}");
    }

    private function schedule(string $date)
    {
        return $this->actingAs($this->manager)->getJson("/api/v1/visits/schedule?from={$date}&to={$date}");
    }

    public function test_a_visit_is_on_both_calendars_once_and_every_change_shows_on_both(): void
    {
        $id = $this->book(['carer_id' => $this->carer->id, 'location' => 'Day centre', 'notes' => 'Bring the form'])
            ->assertCreated()->json('data.id');

        foreach ([$this->calendar(), $this->schedule('2026-12-17')] as $calendar) {
            $calendar->assertOk()
                ->assertJsonCount(1, 'data')
                ->assertJsonPath('data.0.id', $id)
                ->assertJsonPath('data.0.title', 'Personal care')
                ->assertJsonPath('data.0.location', 'Day centre')
                ->assertJsonPath('data.0.service_user_name', 'Sam Taylor')
                ->assertJsonPath('data.0.carer_name', 'Casey Carer');
        }

        // The carer it's assigned to sees it too.
        $this->actingAs($this->carer)->getJson('/api/v1/visits?date=2026-12-17')->assertOk()->assertJsonPath('data.0.id', $id);

        $this->actingAs($this->manager)->patchJson("/api/v1/visits/{$id}", ['visit_date' => '2026-12-18', 'start_time' => '10:00', 'end_time' => '11:00'])->assertOk();
        $this->schedule('2026-12-17')->assertJsonCount(0, 'data');
        foreach ([$this->calendar(), $this->schedule('2026-12-18')] as $calendar) {
            $calendar->assertJsonCount(1, 'data')->assertJsonPath('data.0.visit_date', '2026-12-18')->assertJsonPath('data.0.start_time', '10:00');
        }

        $this->actingAs($this->manager)->postJson("/api/v1/visits/{$id}/cancel", ['reason' => 'Planned absence', 'charge' => false])->assertOk();
        foreach ([$this->calendar(), $this->schedule('2026-12-18')] as $calendar) {
            $calendar->assertJsonCount(1, 'data')->assertJsonPath('data.0.status', 'cancelled')->assertJsonPath('data.0.cancellation_reason', 'Planned absence');
        }
    }

    public function test_a_double_up_call_is_one_entry_on_the_clients_calendar(): void
    {
        $this->book(['carers_required' => 2, 'carer_id' => $this->carer->id])->assertCreated();

        $this->assertSame(2, Visit::count());
        $this->calendar()->assertJsonCount(1, 'data')->assertJsonPath('data.0.carers_required', 2)->assertJsonCount(1, 'data.0.co_carers');
    }

    public function test_the_calendar_only_has_this_clients_visits_in_the_range(): void
    {
        $other = ServiceUser::create(['tenant_id' => $this->tenant->id, 'first_name' => 'Other', 'last_name' => 'Client']);
        $this->book()->assertCreated();
        $this->book(['visit_date' => '2027-02-01'])->assertCreated();
        $this->book(['service_user_id' => $other->id])->assertCreated();

        $this->calendar()->assertOk()->assertJsonCount(1, 'data');
        $this->calendar('2026-12-01', '2027-03-01')->assertUnprocessable()->assertJsonValidationErrors('to');
    }

    public function test_upcoming_and_history_split_every_visit_between_them(): void
    {
        $make = fn (string $date, string $status) => Visit::create([
            'tenant_id' => $this->tenant->id, 'service_user_id' => $this->client->id,
            'visit_date' => $date, 'start_time' => '08:00', 'end_time' => '09:00', 'status' => $status,
        ])->id;

        $today = $make('2026-12-16', 'scheduled');
        $later = $make('2026-12-20', 'scheduled');
        $cancelledLater = $make('2026-12-21', 'cancelled');
        $completed = $make('2026-12-10', 'completed');
        // Never checked in to: it can't still be "upcoming" the week after.
        $forgotten = $make('2026-12-09', 'scheduled');

        $url = "/api/v1/service-users/{$this->client->id}/visits";
        $this->actingAs($this->manager)->getJson("{$url}?view=upcoming")->assertOk()->assertJsonPath('data.*.id', [$today, $later]);
        $this->actingAs($this->manager)->getJson("{$url}?view=history")->assertOk()->assertJsonPath('data.*.id', [$cancelledLater, $completed, $forgotten]);
        $this->actingAs($this->manager)->getJson("{$url}?view=history&status=completed")->assertOk()->assertJsonPath('data.*.id', [$completed]);
        $this->actingAs($this->manager)->getJson($url)->assertUnprocessable();
    }

    public function test_repeating_visits_are_booked_on_the_chosen_days_up_to_a_year_ahead(): void
    {
        // Thursday 17 Dec to Wednesday 30 Dec, Mondays and Fridays.
        $this->book(['recurrence' => ['weekdays' => [1, 5], 'until' => '2026-12-30']])->assertCreated()->assertJsonCount(4, 'data');

        $this->book(['recurrence' => ['weekdays' => [1], 'until' => '2206-12-30']])
            ->assertUnprocessable()->assertJsonValidationErrors(['recurrence.until' => 'up to a year ahead']);
        $this->book(['recurrence' => ['weekdays' => [1], 'until' => '2026-12-18']])
            ->assertUnprocessable()->assertJsonValidationErrors('recurrence.weekdays');
    }

    public function test_the_clients_calendar_refuses_to_book_the_same_visit_twice(): void
    {
        $first = $this->book(['prevent_duplicates' => true])->assertCreated()->json('data.id');
        $this->book(['prevent_duplicates' => true])->assertUnprocessable()->assertJsonValidationErrors(['start_time' => '17 Dec 2026']);
        $this->assertSame(1, Visit::count());

        // A cancelled visit doesn't hold its slot, and other times are fine.
        $this->book(['prevent_duplicates' => true, 'start_time' => '12:00', 'end_time' => '12:30'])->assertCreated();
        $this->actingAs($this->manager)->postJson("/api/v1/visits/{$first}/cancel", ['reason' => 'Other', 'charge' => false])->assertOk();
        $this->book(['prevent_duplicates' => true])->assertCreated();
    }

    public function test_who_can_see_and_change_a_clients_calendar(): void
    {
        $otherTenant = Tenant::create(['name' => 'Tenant B', 'slug' => 'tenant-b', 'country' => 'UK']);
        $outsider = User::factory()->withRoles('Manager')->create(['tenant_id' => $otherTenant->id]);
        $privacyOfficer = User::factory()->withRoles('Privacy Officer')->create(['tenant_id' => $this->tenant->id]);
        $this->book()->assertCreated();
        $url = "/api/v1/service-users/{$this->client->id}/visits/calendar?from=2026-12-01&to=2026-12-31";

        // Reads clients' records but doesn't plan visits.
        $this->actingAs($privacyOfficer)->getJson($url)->assertOk()->assertJsonCount(1, 'data');
        $this->actingAs($privacyOfficer)->postJson('/api/v1/visits', [
            'service_user_id' => $this->client->id, 'visit_date' => '2026-12-19', 'start_time' => '08:00', 'end_time' => '09:00',
        ])->assertForbidden();

        $this->actingAs($this->carer)->getJson($url)->assertForbidden();
        $this->assertContains($this->actingAs($outsider)->getJson($url)->status(), [403, 404]);
    }
}
