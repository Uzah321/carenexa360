<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Identity\Support\DefaultRoles;
use App\Modules\Incidents\Models\Incident;
use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\Visits\Models\Visit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

/**
 * The access rules in RoleAccess: what each role reaches, and what a carer
 * (Carer / Domestic) is limited to — their own visits, incidents they
 * reported, and no client records.
 */
class RoleAccessTest extends TestCase
{
    use RefreshDatabase;

    protected Tenant $tenant;

    protected ServiceUser $client;

    protected function setUp(): void
    {
        parent::setUp();

        $this->tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'UK']);
        $this->client = ServiceUser::create(['tenant_id' => $this->tenant->id, 'first_name' => 'Ruth', 'last_name' => 'Moyo']);
    }

    protected function user(string ...$roles): User
    {
        return User::factory()->withRoles(...$roles)->create(['tenant_id' => $this->tenant->id]);
    }

    protected function visitFor(User $carer, ?ServiceUser $client = null): Visit
    {
        return Visit::create([
            'tenant_id' => $this->tenant->id,
            'service_user_id' => ($client ?? $this->client)->id,
            'carer_id' => $carer->id,
            'visit_date' => '2026-09-10',
            'start_time' => '09:00',
            'end_time' => '10:00',
            'status' => 'scheduled',
        ]);
    }

    public function test_every_tenant_gets_exactly_the_new_roles(): void
    {
        $names = Role::where('tenant_id', $this->tenant->id)->pluck('name')->sort()->values()->all();

        $this->assertSame(collect(DefaultRoles::TENANT_ROLES)->sort()->values()->all(), $names);
        $this->assertNotContains('Organization Owner', $names);
    }

    // ---- Carer / Domestic --------------------------------------------------

    public function test_a_carer_cannot_open_client_records(): void
    {
        $carer = $this->user('Carer / Domestic');

        $this->actingAs($carer)->getJson("/api/v1/service-users/{$this->client->id}")->assertForbidden();
        $this->actingAs($carer)->getJson("/api/v1/service-users/{$this->client->id}/care-plans")->assertForbidden();
        $this->actingAs($carer)->getJson("/api/v1/service-users/{$this->client->id}/medications")->assertForbidden();
        $this->actingAs($carer)->postJson('/api/v1/service-users', ['first_name' => 'New', 'last_name' => 'Client'])->assertForbidden();
        $this->actingAs($carer)->getJson('/api/v1/assessment-templates')->assertForbidden();
    }

    public function test_a_carers_client_list_only_holds_the_people_they_visit(): void
    {
        $carer = $this->user('Carer / Domestic');
        $other = ServiceUser::create(['tenant_id' => $this->tenant->id, 'first_name' => 'Someone', 'last_name' => 'Else']);
        $this->visitFor($carer);

        $ids = collect($this->actingAs($carer)->getJson('/api/v1/service-users')->assertOk()->json('data'))->pluck('id');
        $this->assertSame([$this->client->id], $ids->all());

        $nurseIds = collect($this->actingAs($this->user('Nurse / Senior Carer'))->getJson('/api/v1/service-users')->json('data'))->pluck('id');
        $this->assertEqualsCanonicalizing([$this->client->id, $other->id], $nurseIds->all());
    }

    public function test_a_carer_only_sees_and_works_on_their_own_visits(): void
    {
        $carer = $this->user('Carer / Domestic');
        $colleague = $this->user('Carer / Domestic');
        $mine = $this->visitFor($carer);
        $theirs = $this->visitFor($colleague);

        // Even asking for someone else's visits by carer_id only returns your own.
        $ids = collect($this->actingAs($carer)->getJson("/api/v1/visits?carer_id={$colleague->id}")->assertOk()->json('data'))->pluck('id');
        $this->assertNotContains($theirs->id, $ids->all());
        $this->assertSame([$mine->id], collect($this->actingAs($carer)->getJson('/api/v1/visits')->json('data'))->pluck('id')->all());

        $this->actingAs($carer)->getJson("/api/v1/visits/{$mine->id}")->assertOk();
        $this->actingAs($carer)->getJson("/api/v1/visits/{$theirs->id}")->assertForbidden();
        $this->actingAs($carer)->patchJson("/api/v1/visits/{$theirs->id}", ['notes' => 'x'])->assertForbidden();
        $this->actingAs($carer)->postJson("/api/v1/visits/{$theirs->id}/check-out", ['latitude' => 0, 'longitude' => 0])->assertForbidden();
        $this->actingAs($carer)->getJson("/api/v1/visits/route?carer_id={$colleague->id}&date=2026-09-10")->assertForbidden();

        // Scheduling roles see everyone's.
        $allIds = collect($this->actingAs($this->user('Staff Allocation'))->getJson('/api/v1/visits')->json('data'))->pluck('id');
        $this->assertEqualsCanonicalizing([$mine->id, $theirs->id], $allIds->all());
    }

    public function test_a_carer_can_report_an_incident_and_see_only_what_they_reported(): void
    {
        $carer = $this->user('Carer / Domestic');
        $nurse = $this->user('Nurse / Senior Carer');
        $theirs = Incident::create([
            'tenant_id' => $this->tenant->id, 'service_user_id' => $this->client->id, 'type' => 'fall',
            'severity' => 'low', 'description' => 'Reported by the nurse', 'status' => 'reported', 'reported_by' => $nurse->id,
        ]);

        $mine = $this->actingAs($carer)->postJson('/api/v1/incidents', [
            'service_user_id' => $this->client->id, 'type' => 'fall', 'severity' => 'medium', 'description' => 'Slipped in the hall.',
        ])->assertCreated()->json('data.id');

        $this->assertSame([$mine], collect($this->actingAs($carer)->getJson('/api/v1/incidents')->json('data'))->pluck('id')->all());
        $this->actingAs($carer)->getJson("/api/v1/incidents/{$mine}")->assertOk();
        $this->actingAs($carer)->getJson("/api/v1/incidents/{$theirs->id}")->assertForbidden();
        $this->actingAs($carer)->patchJson("/api/v1/incidents/{$mine}", ['status' => 'closed'])->assertForbidden();

        $this->assertCount(2, $this->actingAs($nurse)->getJson('/api/v1/incidents')->json('data'));
    }

    public function test_documents_follow_the_access_of_what_they_belong_to(): void
    {
        Storage::fake('local');
        $nurse = $this->user('Nurse / Senior Carer');
        $documentId = $this->actingAs($nurse)->postJson("/api/v1/service-users/{$this->client->id}/documents", [
            'file' => UploadedFile::fake()->create('consent.pdf', 10, 'application/pdf'),
            'category' => 'Consent form',
        ])->assertCreated()->json('data.id');

        $this->actingAs($this->user('Carer / Domestic'))->get("/api/v1/documents/{$documentId}/download")->assertForbidden();
        $this->actingAs($this->user('Carer / Domestic'))->deleteJson("/api/v1/documents/{$documentId}")->assertForbidden();
        $this->actingAs($this->user('Privacy Officer'))->get("/api/v1/documents/{$documentId}/download")->assertOk();
    }

    // ---- The office roles ---------------------------------------------------

    public function test_each_area_is_open_to_exactly_its_roles(): void
    {
        $cases = [
            '/api/v1/invoices' => ['Administrator', 'Manager', 'Staff Allocation'],
            '/api/v1/pay-periods' => ['Administrator', 'Manager', 'Staff Allocation'],
            '/api/v1/audit-log' => ['Administrator', 'Manager', 'Privacy Officer'],
            '/api/v1/complaints' => ['Administrator', 'Manager'],
            '/api/v1/spot-checks' => ['Administrator', 'Manager'],
            '/api/v1/safeguarding-cases' => ['Administrator', 'Manager', 'Operations Management'],
            '/api/v1/compliance-requirements' => ['Administrator', 'Manager', 'Operations Management'],
            '/api/v1/shifts' => ['Administrator', 'Manager', 'Operations Management', 'Staff Allocation', 'Nurse / Senior Carer'],
            '/api/v1/operations-dashboard' => ['Administrator', 'Manager', 'Operations Management', 'Staff Allocation', 'Nurse / Senior Carer'],
            '/api/v1/user-roles' => ['Administrator'],
        ];
        $users = collect(DefaultRoles::STAFF_ROLES)->mapWithKeys(fn ($role) => [$role => $this->user($role)]);

        foreach ($cases as $url => $allowed) {
            foreach ($users as $role => $user) {
                $status = $this->actingAs($user)->getJson($url)->status();
                $this->assertSame(
                    in_array($role, $allowed, true) ? 200 : 403,
                    $status,
                    "{$role} on {$url}"
                );
            }
        }
    }

    public function test_someone_with_two_roles_gets_both(): void
    {
        $nurseWhoAllocates = $this->user('Nurse / Senior Carer', 'Staff Allocation');

        $this->actingAs($nurseWhoAllocates)->getJson('/api/v1/invoices')->assertOk();
        $this->actingAs($nurseWhoAllocates)->getJson("/api/v1/service-users/{$this->client->id}")->assertOk();
        $this->actingAs($nurseWhoAllocates)->getJson('/api/v1/complaints')->assertForbidden();
    }

    public function test_restricted_reports_need_their_own_access(): void
    {
        $nurse = $this->user('Nurse / Senior Carer');
        $manager = $this->user('Manager');

        foreach (['vaccinations', 'safeguarding_concerns', 'complaints', 'invoices'] as $key) {
            $this->actingAs($nurse)->getJson("/api/v1/reports/generate?key={$key}")->assertForbidden();
            $this->actingAs($manager)->getJson("/api/v1/reports/generate?key={$key}")->assertOk();
        }

        $this->actingAs($nurse)->getJson('/api/v1/reports/generate?key=missed_visits')->assertOk();
        $this->actingAs($this->user('Carer / Domestic'))->getJson('/api/v1/reports/generate?key=missed_visits')->assertForbidden();
    }

    public function test_only_an_administrator_can_give_office_roles_when_adding_staff(): void
    {
        $manager = $this->user('Manager');
        $staff = fn (string $email, array $roles) => ['name' => 'New Person', 'email' => $email, 'password' => 'password123', 'roles' => $roles];

        $this->actingAs($manager)->postJson('/api/v1/staff', $staff('carer@example.test', ['Carer / Domestic']))->assertCreated();
        $this->actingAs($manager)->postJson('/api/v1/staff', $staff('boss@example.test', ['Administrator']))->assertForbidden();
        $this->actingAs($manager)->postJson('/api/v1/staff', $staff('mgr@example.test', ['Nurse / Senior Carer', 'Manager']))->assertForbidden();
        $this->assertDatabaseMissing('users', ['email' => 'boss@example.test']);

        $this->actingAs($this->user('Administrator'))->postJson('/api/v1/staff', $staff('boss@example.test', ['Administrator']))->assertCreated();
        $this->actingAs($this->user('Staff Allocation'))->postJson('/api/v1/staff', $staff('x@example.test', ['Carer / Domestic']))->assertForbidden();
    }

    public function test_assessment_templates_are_created_by_the_checklist_roles_only(): void
    {
        $template = ['name' => 'Initial assessment', 'fields' => [['key' => 'mobility', 'label' => 'Mobility', 'type' => 'text']]];

        $this->actingAs($this->user('Nurse / Senior Carer'))->postJson('/api/v1/assessment-templates', $template)->assertForbidden();
        $this->actingAs($this->user('Operations Management'))->postJson('/api/v1/assessment-templates', $template)->assertCreated();
    }

    // ---- System Settings sections ---------------------------------------------

    public function test_each_settings_section_has_its_own_roles(): void
    {
        $url = "/api/v1/organizations/tenants/{$this->tenant->id}";
        $company = ['name' => 'Renamed Care'];
        $reference = ['settings' => ['reference_data' => ['care_tasks' => ['Personal care']]]];
        $pathway = ['settings' => ['care_pathway' => [
            'assessment_within_days' => 3, 'care_plan_within_days' => 7, 'first_review_within_weeks' => 6,
            'review_interval_months' => 6, 'risk_review_interval_months' => 3,
        ]]];
        $general = ['settings' => ['overtime_weekly_hours' => 45]];

        $allocator = $this->user('Staff Allocation');
        $this->actingAs($allocator)->patchJson($url, $company)->assertOk();
        $this->actingAs($allocator)->patchJson($url, $reference)->assertOk();
        $this->actingAs($allocator)->patchJson($url, $pathway)->assertForbidden();
        $this->actingAs($allocator)->patchJson($url, $general)->assertForbidden();
        // Mixing in a section you can't change refuses the whole request.
        $this->actingAs($allocator)->patchJson($url, ['name' => 'Sneaky', ...$general])->assertForbidden();

        $manager = $this->user('Manager');
        $this->actingAs($manager)->patchJson($url, $pathway)->assertOk();
        $this->actingAs($manager)->patchJson($url, $general)->assertForbidden();

        $this->actingAs($this->user('Nurse / Senior Carer'))->patchJson($url, $company)->assertForbidden();
        $this->actingAs($this->user('Administrator'))->patchJson($url, $general)->assertOk();

        $this->assertSame('Renamed Care', $this->tenant->fresh()->name);
    }

    public function test_locations_are_for_administrators(): void
    {
        $url = "/api/v1/organizations/tenants/{$this->tenant->id}/branches";
        $branch = ['name' => 'North', 'country' => 'UK'];

        $this->actingAs($this->user('Manager'))->postJson($url, $branch)->assertForbidden();
        $this->actingAs($this->user('Administrator'))->postJson($url, $branch)->assertSuccessful();
    }

    // ---- Moving existing users onto the new roles -------------------------------

    public function test_the_migration_moves_everyone_off_the_retired_roles(): void
    {
        app(PermissionRegistrar::class)->setPermissionsTeamId($this->tenant->id);
        $legacy = fn (string $name) => Role::firstOrCreate(['name' => $name, 'guard_name' => 'web', 'tenant_id' => $this->tenant->id]);

        $owner = User::factory()->create(['tenant_id' => $this->tenant->id]);
        $owner->assignRole($legacy('Organization Owner'));
        $nurseAndSenior = User::factory()->create(['tenant_id' => $this->tenant->id]);
        $nurseAndSenior->assignRole([$legacy('Nurse'), $legacy('Senior Carer')]);
        $careManagerInFinance = User::factory()->create(['tenant_id' => $this->tenant->id]);
        $careManagerInFinance->assignRole([$legacy('Care Manager'), $legacy('Finance Officer')]);
        $receptionist = User::factory()->create(['tenant_id' => $this->tenant->id]);
        $receptionist->assignRole($legacy('Receptionist'));
        $patient = User::factory()->create(['tenant_id' => $this->tenant->id]);
        $patient->assignRole($legacy('Service User / Patient'));
        $auditor = User::factory()->create(['tenant_id' => $this->tenant->id]);
        $auditor->assignRole($legacy('Auditor'));

        (require database_path('migrations/2026_12_02_100000_consolidate_tenant_roles.php'))->up();

        $rolesOf = fn (User $user) => DB::table('model_has_roles')
            ->join('roles', 'roles.id', '=', 'model_has_roles.role_id')
            ->where('model_has_roles.model_id', $user->id)
            ->orderBy('roles.name')
            ->pluck('roles.name')
            ->all();

        $this->assertSame(['Administrator'], $rolesOf($owner));
        $this->assertSame(['Nurse / Senior Carer'], $rolesOf($nurseAndSenior));
        $this->assertSame(['Operations Management', 'Staff Allocation'], $rolesOf($careManagerInFinance));
        $this->assertSame(['Carer / Domestic'], $rolesOf($receptionist));
        $this->assertSame([], $rolesOf($patient));
        $this->assertSame(['Privacy Officer'], $rolesOf($auditor));

        $this->assertSame(
            collect(DefaultRoles::TENANT_ROLES)->sort()->values()->all(),
            Role::where('tenant_id', $this->tenant->id)->pluck('name')->sort()->values()->all(),
        );
    }
}
