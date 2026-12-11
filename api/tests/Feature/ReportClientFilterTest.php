<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\CareNotes\Models\CareNote;
use App\Modules\Hr\Models\LeaveRequest;
use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\Visits\Models\Visit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Every report can be narrowed to one client. */
class ReportClientFilterTest extends TestCase
{
    use RefreshDatabase;

    private function setUpTwoClients(): array
    {
        $tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'United Kingdom']);
        $admin = User::factory()->withRoles('Administrator')->create(['tenant_id' => $tenant->id]);
        $carerA = User::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Carer Ann']);
        $carerB = User::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Carer Bob']);
        $sam = ServiceUser::create(['tenant_id' => $tenant->id, 'first_name' => 'Sam', 'last_name' => 'Taylor', 'status' => 'active']);
        $ruth = ServiceUser::create(['tenant_id' => $tenant->id, 'first_name' => 'Ruth', 'last_name' => 'Brown', 'status' => 'active']);

        foreach ([[$sam, $carerA], [$ruth, $carerB]] as [$client, $carer]) {
            Visit::create([
                'tenant_id' => $tenant->id, 'service_user_id' => $client->id, 'carer_id' => $carer->id,
                'visit_date' => '2026-06-15', 'start_time' => '09:00', 'end_time' => '10:00', 'status' => 'completed',
            ]);
            $note = CareNote::create([
                'tenant_id' => $tenant->id, 'service_user_id' => $client->id, 'author_id' => $carer->id,
                'body' => "Note about {$client->first_name}",
            ]);
            $note->forceFill(['created_at' => '2026-06-15 10:00:00'])->save();
            LeaveRequest::create([
                'tenant_id' => $tenant->id, 'user_id' => $carer->id, 'type' => 'annual',
                'start_date' => '2026-06-20', 'end_date' => '2026-06-21', 'status' => 'approved',
            ]);
        }

        return compact('tenant', 'admin', 'sam', 'ruth');
    }

    private function generate(User $user, string $key, ?int $clientId = null)
    {
        $query = http_build_query(array_filter(['key' => $key, 'from' => '2026-06-01', 'to' => '2026-06-30', 'service_user_id' => $clientId]));

        return $this->actingAs($user)->getJson("/api/v1/reports/generate?{$query}");
    }

    public function test_client_reports_show_only_the_chosen_clients_records(): void
    {
        ['admin' => $admin, 'sam' => $sam] = $this->setUpTwoClients();

        $this->generate($admin, 'visit_history')->assertOk()->assertJsonCount(2, 'rows');
        $this->generate($admin, 'visit_history', $sam->id)->assertOk()
            ->assertJsonCount(1, 'rows')
            ->assertJsonPath('rows.0.client', 'Sam Taylor');

        $notes = $this->generate($admin, 'daily_notes', $sam->id)->assertOk();
        $this->assertSame(['Note about Sam'], collect($notes->json('rows'))->pluck('note')->all());
    }

    public function test_staff_reports_show_the_chosen_clients_carers(): void
    {
        ['admin' => $admin, 'sam' => $sam] = $this->setUpTwoClients();

        $this->generate($admin, 'leave_report')->assertOk()->assertJsonCount(2, 'rows');
        $rows = $this->generate($admin, 'leave_report', $sam->id)->assertOk()->json('rows');
        $this->assertCount(1, $rows);
        $this->assertStringContainsString('Carer Ann', json_encode($rows));
    }

    public function test_every_report_runs_for_one_client(): void
    {
        ['admin' => $admin, 'sam' => $sam] = $this->setUpTwoClients();

        $source = file_get_contents(app_path('Modules/Reports/Http/Controllers/ReportGeneratorController.php'));
        preg_match('/private function dispatch\(.*?default => throw/s', $source, $dispatch);
        preg_match_all("/^\\s+'([a-z0-9_]+)' => /m", $dispatch[0], $keys);
        $this->assertGreaterThan(90, count($keys[1]));

        foreach ($keys[1] as $key) {
            $response = $this->generate($admin, $key, $sam->id);
            $this->assertSame(200, $response->status(), "{$key}: ".$response->getContent());
        }
    }

    public function test_a_client_from_another_organisation_is_refused(): void
    {
        ['admin' => $admin] = $this->setUpTwoClients();
        $other = Tenant::create(['name' => 'Tenant B', 'slug' => 'tenant-b', 'country' => 'United Kingdom']);
        $stranger = ServiceUser::withoutGlobalScopes()->create(['tenant_id' => $other->id, 'first_name' => 'X', 'last_name' => 'Y']);

        $this->generate($admin, 'visit_history', $stranger->id)->assertNotFound();
    }

    public function test_the_filter_is_off_again_after_a_report(): void
    {
        ['admin' => $admin, 'sam' => $sam] = $this->setUpTwoClients();

        $this->generate($admin, 'visit_history', $sam->id)->assertOk();

        // Both clients' records are back in view once the report is done.
        $this->assertSame(2, Visit::count());
        $this->assertSame(2, ServiceUser::count());
        $this->generate($admin, 'visit_history')->assertOk()->assertJsonCount(2, 'rows');
    }
}
