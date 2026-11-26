<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Organization\Models\Tenant;
use App\Modules\Reports\Support\ReportRoles;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

/** Care Managers run the care side and stay out of finance: no money reports, no revenue on the dashboard. */
class CareManagerFinanceAccessTest extends TestCase
{
    use RefreshDatabase;

    private Tenant $tenant;

    protected function setUp(): void
    {
        parent::setUp();

        $this->tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'UK', 'currency' => 'GBP']);
        app(PermissionRegistrar::class)->setPermissionsTeamId($this->tenant->id);
    }

    private function userWithRole(string $role): User
    {
        $user = User::factory()->create(['tenant_id' => $this->tenant->id]);
        $user->assignRole(Role::where(['name' => $role, 'tenant_id' => $this->tenant->id])->firstOrFail());

        return $user;
    }

    public function test_a_care_manager_cannot_run_any_report_with_money_in_it(): void
    {
        $careManager = $this->userWithRole('Care Manager');

        foreach (ReportRoles::FINANCE_REPORT_KEYS as $key) {
            $this->actingAs($careManager)
                ->getJson("/api/v1/reports/generate?key={$key}")
                ->assertForbidden();
        }

        // Care reports, including the visit audit report, are unaffected.
        $this->actingAs($careManager)->getJson('/api/v1/reports/generate?key=visit_detail_period')->assertOk();
        $this->actingAs($careManager)->getJson('/api/v1/reports/generate?key=all_incidents')->assertOk();
    }

    public function test_managers_with_finance_access_can_still_run_money_reports(): void
    {
        $admin = $this->userWithRole('Organization Admin');
        $branchManager = $this->userWithRole('Branch Manager');

        $this->actingAs($admin)->getJson('/api/v1/reports/generate?key=invoices')->assertOk();
        $this->actingAs($branchManager)->getJson('/api/v1/reports/generate?key=profit_margin')->assertOk();
    }

    public function test_the_operations_dashboard_hides_money_from_a_care_manager_only(): void
    {
        $careManager = $this->userWithRole('Care Manager');
        $branchManager = $this->userWithRole('Branch Manager');

        $this->actingAs($careManager)->getJson('/api/v1/operations-dashboard')
            ->assertOk()
            ->assertJsonPath('headline.revenue_this_month', null)
            ->assertJsonPath('headline.outstanding_invoices_total', null)
            ->assertJsonPath('trends.revenue', null)
            ->assertJsonPath('headline.active_service_users', 0);

        $response = $this->actingAs($branchManager)->getJson('/api/v1/operations-dashboard')->assertOk();
        $this->assertIsNumeric($response->json('headline.revenue_this_month'));
        $this->assertCount(8, $response->json('trends.revenue'));
    }
}
