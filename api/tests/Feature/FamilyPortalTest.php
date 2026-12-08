<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\CarePlanning\Models\CarePlan;
use App\Modules\CarePlanning\Models\CarePlanSection;
use App\Modules\Documents\Models\Document;
use App\Modules\Incidents\Models\Incident;
use App\Modules\MedicalHistory\Models\MedicalHistoryEntry;
use App\Modules\Medications\Models\Medication;
use App\Modules\Medications\Models\MedicationAdministration;
use App\Modules\Observations\Models\Observation;
use App\Modules\Organization\Models\Tenant;
use App\Modules\Quality\Models\Complaint;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\ServiceUsers\Models\ServiceUserContact;
use App\Modules\Visits\Models\Visit;
use App\Support\Time\TenantClock;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

class FamilyPortalTest extends TestCase
{
    use RefreshDatabase;

    protected function makeFamilyMember(): array
    {
        $tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'Zimbabwe']);
        $serviceUser = ServiceUser::create([
            'tenant_id' => $tenant->id,
            'first_name' => 'Ruth',
            'last_name' => 'Chikafu',
        ]);
        $familyUser = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Mary Chikafu',
            'email' => 'mary@family.test',
            'password' => 'password123',
        ]);
        app(PermissionRegistrar::class)->setPermissionsTeamId($tenant->id);
        $role = Role::where(['name' => 'Family Member', 'tenant_id' => $tenant->id])->firstOrFail();
        $familyUser->assignRole($role);
        $contact = ServiceUserContact::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $serviceUser->id,
            'user_id' => $familyUser->id,
            'type' => 'family',
            'name' => 'Mary Chikafu',
        ]);

        return compact('tenant', 'serviceUser', 'familyUser', 'contact');
    }

    public function test_granting_portal_access_creates_a_working_login(): void
    {
        $tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'Zimbabwe']);
        $admin = User::factory()->withRoles('Administrator')->create(['tenant_id' => $tenant->id]);
        $serviceUser = ServiceUser::create(['tenant_id' => $tenant->id, 'first_name' => 'Ruth', 'last_name' => 'Chikafu']);
        $contact = ServiceUserContact::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $serviceUser->id,
            'type' => 'family',
            'name' => 'Mary Chikafu',
        ]);

        $response = $this->actingAs($admin)->postJson(
            "/api/v1/service-users/{$serviceUser->id}/contacts/{$contact->id}/grant-portal-access",
            ['email' => 'mary@family.test', 'password' => 'password123'],
        );

        $response->assertOk()->assertJsonPath('data.has_portal_access', true);

        $familyUser = User::where('email', 'mary@family.test')->firstOrFail();
        $this->assertTrue($familyUser->hasRole('Family Member'));

        $this->actingAs($familyUser)
            ->getJson('/api/v1/family-portal')
            ->assertOk()
            ->assertJsonCount(1, 'data');
    }

    public function test_family_member_is_blocked_from_every_staff_only_endpoint(): void
    {
        ['familyUser' => $familyUser] = $this->makeFamilyMember();

        $this->actingAs($familyUser)->getJson('/api/v1/service-users')->assertForbidden();
        $this->actingAs($familyUser)->getJson('/api/v1/staff')->assertForbidden();
        $this->actingAs($familyUser)->getJson('/api/v1/visits')->assertForbidden();
    }

    public function test_family_member_can_only_view_their_own_linked_service_user(): void
    {
        ['tenant' => $tenant, 'familyUser' => $familyUser, 'serviceUser' => $ownServiceUser] = $this->makeFamilyMember();
        $otherServiceUser = ServiceUser::create(['tenant_id' => $tenant->id, 'first_name' => 'Jane', 'last_name' => 'Doe']);

        $this->actingAs($familyUser)
            ->getJson("/api/v1/family-portal/{$ownServiceUser->id}")
            ->assertOk()
            ->assertJsonPath('service_user.id', $ownServiceUser->id);

        $this->actingAs($familyUser)
            ->getJson("/api/v1/family-portal/{$otherServiceUser->id}")
            ->assertForbidden();
    }

    public function test_family_view_only_shows_documents_flagged_visible_to_family(): void
    {
        ['familyUser' => $familyUser, 'serviceUser' => $serviceUser] = $this->makeFamilyMember();

        $serviceUser->documents()->create([
            'tenant_id' => $serviceUser->tenant_id,
            'category' => 'care-plan-summary',
            'original_filename' => 'shared.pdf',
            'path' => 'documents/shared.pdf',
            'mime_type' => 'application/pdf',
            'size' => 100,
            'version' => 1,
            'visible_to_family' => true,
        ]);
        $serviceUser->documents()->create([
            'tenant_id' => $serviceUser->tenant_id,
            'category' => 'safeguarding-evidence',
            'original_filename' => 'private.pdf',
            'path' => 'documents/private.pdf',
            'mime_type' => 'application/pdf',
            'size' => 100,
            'version' => 1,
            'visible_to_family' => false,
        ]);

        $response = $this->actingAs($familyUser)->getJson("/api/v1/family-portal/{$serviceUser->id}");

        $response->assertOk()
            ->assertJsonCount(1, 'documents')
            ->assertJsonPath('documents.0.original_filename', 'shared.pdf');
    }

    public function test_family_view_of_incidents_excludes_internal_investigation_fields(): void
    {
        ['familyUser' => $familyUser, 'serviceUser' => $serviceUser, 'tenant' => $tenant] = $this->makeFamilyMember();
        $admin = User::factory()->withRoles('Administrator')->create(['tenant_id' => $tenant->id]);

        Incident::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $serviceUser->id,
            'type' => 'fall',
            'severity' => 'medium',
            'description' => 'Slipped in the bathroom.',
            'status' => 'investigating',
            'reported_by' => $admin->id,
            'investigation_notes' => 'Internal staff notes not for family.',
            'corrective_actions' => 'Non-slip mat installed.',
        ]);

        $response = $this->actingAs($familyUser)->getJson("/api/v1/family-portal/{$serviceUser->id}");

        $response->assertOk()->assertJsonCount(1, 'incidents');
        $incident = $response->json('incidents.0');
        $this->assertArrayNotHasKey('investigation_notes', $incident);
        $this->assertArrayNotHasKey('corrective_actions', $incident);
        $this->assertSame('Slipped in the bathroom.', $incident['description']);
    }

    protected function document(ServiceUser $serviceUser, string $filename, bool $visibleToFamily): Document
    {
        Storage::disk('local')->put("documents/{$filename}", 'contents');

        return $serviceUser->documents()->create([
            'tenant_id' => $serviceUser->tenant_id,
            'category' => 'Correspondence',
            'original_filename' => $filename,
            'path' => "documents/{$filename}",
            'mime_type' => 'application/pdf',
            'size' => 8,
            'version' => 1,
            'visible_to_family' => $visibleToFamily,
        ]);
    }

    public function test_family_can_download_shared_documents_only(): void
    {
        Storage::fake('local');
        ['familyUser' => $familyUser, 'serviceUser' => $serviceUser, 'tenant' => $tenant] = $this->makeFamilyMember();
        $otherServiceUser = ServiceUser::create(['tenant_id' => $tenant->id, 'first_name' => 'Jane', 'last_name' => 'Doe']);

        $shared = $this->document($serviceUser, 'shared.pdf', true);
        $private = $this->document($serviceUser, 'private.pdf', false);
        $otherClients = $this->document($otherServiceUser, 'other.pdf', true);

        $this->actingAs($familyUser)
            ->get("/api/v1/family-portal/{$serviceUser->id}/documents/{$shared->id}/download")
            ->assertOk()
            ->assertDownload('shared.pdf');

        $this->actingAs($familyUser)
            ->get("/api/v1/family-portal/{$serviceUser->id}/documents/{$private->id}/download")
            ->assertNotFound();

        // Another client's document, reached through their own relative's URL.
        $this->actingAs($familyUser)
            ->get("/api/v1/family-portal/{$serviceUser->id}/documents/{$otherClients->id}/download")
            ->assertNotFound();

        $this->actingAs($familyUser)
            ->get("/api/v1/family-portal/{$otherServiceUser->id}/documents/{$otherClients->id}/download")
            ->assertForbidden();
    }

    public function test_family_sees_what_happened_on_each_visit_but_not_staff_notes(): void
    {
        ['familyUser' => $familyUser, 'serviceUser' => $serviceUser, 'tenant' => $tenant] = $this->makeFamilyMember();
        $grace = User::factory()->withRoles('Carer / Domestic')->create(['tenant_id' => $tenant->id, 'name' => 'Grace Moyo']);
        $tendai = User::factory()->withRoles('Carer / Domestic')->create(['tenant_id' => $tenant->id, 'name' => 'Tendai Banda']);
        $today = TenantClock::today($tenant->id);
        $yesterday = Carbon::parse($today)->subDay()->toDateString();

        // A double-up call: two slots, one row for the family.
        $groupKey = (string) Str::uuid();
        foreach ([[$grace, 1], [$tendai, 2]] as [$carer, $slot]) {
            Visit::create([
                'tenant_id' => $tenant->id,
                'service_user_id' => $serviceUser->id,
                'carer_id' => $carer->id,
                'visit_date' => $yesterday,
                'start_time' => '08:00',
                'end_time' => '08:30',
                'status' => 'completed',
                'check_in_at' => "{$yesterday} 08:04:00",
                'check_out_at' => "{$yesterday} 08:33:00",
                'check_in_lat' => 51.5,
                'check_in_lng' => -0.12,
                'care_tasks' => ['Breakfast', 'Wash'],
                'completed_care_tasks' => ['Breakfast'],
                'notes' => 'Key safe code 1234',
                'group_key' => $groupKey,
                'carers_required' => 2,
                'slot' => $slot,
            ]);
        }
        Visit::create([
            'tenant_id' => $tenant->id,
            'service_user_id' => $serviceUser->id,
            'carer_id' => $grace->id,
            'visit_date' => Carbon::parse($today)->addDay()->toDateString(),
            'start_time' => '09:00',
            'end_time' => '09:30',
            'status' => 'scheduled',
        ]);

        $response = $this->actingAs($familyUser)->getJson("/api/v1/family-portal/{$serviceUser->id}");

        $response->assertOk()
            ->assertJsonCount(1, 'recent_visits')
            ->assertJsonCount(1, 'upcoming_visits');
        $visit = $response->json('recent_visits.0');
        $this->assertSame(['Grace Moyo', 'Tendai Banda'], $visit['carer_names']);
        $this->assertSame(['Breakfast'], $visit['completed_care_tasks']);
        $this->assertNotNull($visit['arrived_at']);
        $this->assertNotNull($visit['left_at']);
        foreach (['notes', 'check_in_lat', 'check_in_lng', 'override_reason', 'cancellation_notes', 'cancellation_charge_percent'] as $staffOnly) {
            $this->assertArrayNotHasKey($staffOnly, $visit);
        }
        $this->assertEqualsCanonicalizing(['Grace Moyo', 'Tendai Banda'], $response->json('care_team.carers'));

        $serviceUserData = $response->json('service_user');
        $this->assertArrayNotHasKey('nhs_number', $serviceUserData);
        $this->assertArrayNotHasKey('capacity_consent_notes', $serviceUserData);
    }

    public function test_family_sees_current_medication_health_and_wellbeing_readings(): void
    {
        ['familyUser' => $familyUser, 'serviceUser' => $serviceUser, 'tenant' => $tenant] = $this->makeFamilyMember();

        $metformin = Medication::create([
            'tenant_id' => $tenant->id, 'service_user_id' => $serviceUser->id, 'name' => 'Metformin', 'strength' => '500mg',
            'dose' => '1 tablet', 'frequency' => 'Twice daily', 'start_date' => '2026-01-01', 'status' => 'active', 'stock_on_hand' => 20,
        ]);
        Medication::create([
            'tenant_id' => $tenant->id, 'service_user_id' => $serviceUser->id, 'name' => 'Aspirin',
            'dose' => '1 tablet', 'frequency' => 'Daily', 'start_date' => '2026-01-01', 'status' => 'discontinued',
        ]);
        MedicationAdministration::create([
            'tenant_id' => $tenant->id, 'medication_id' => $metformin->id, 'status' => 'not_given',
            'not_given_reason' => 'refused', 'administered_at' => now()->subDay(), 'notes' => 'Staff-only note',
        ]);
        MedicationAdministration::create([
            'tenant_id' => $tenant->id, 'medication_id' => $metformin->id, 'status' => 'administered', 'administered_at' => now()->subDays(10),
        ]);

        Observation::create([
            'tenant_id' => $tenant->id, 'service_user_id' => $serviceUser->id, 'type' => 'blood_pressure',
            'value' => ['systolic' => 130, 'diastolic' => 80], 'unit' => 'mmHg', 'recorded_at' => now()->subDays(2), 'notes' => 'Staff-only note',
        ]);
        Observation::create([
            'tenant_id' => $tenant->id, 'service_user_id' => $serviceUser->id, 'type' => 'pulse',
            'value' => ['value' => 70], 'recorded_at' => now()->subDays(2), 'archived_at' => now(),
        ]);

        MedicalHistoryEntry::create(['tenant_id' => $tenant->id, 'service_user_id' => $serviceUser->id, 'category' => 'allergy', 'name' => 'Penicillin', 'status' => 'active', 'severity' => 'severe']);
        MedicalHistoryEntry::create(['tenant_id' => $tenant->id, 'service_user_id' => $serviceUser->id, 'category' => 'allergy', 'name' => 'Latex', 'status' => 'resolved']);
        MedicalHistoryEntry::create(['tenant_id' => $tenant->id, 'service_user_id' => $serviceUser->id, 'category' => 'condition', 'name' => 'Type 2 diabetes', 'status' => 'active']);

        $response = $this->actingAs($familyUser)->getJson("/api/v1/family-portal/{$serviceUser->id}");

        $response->assertOk()
            ->assertJsonCount(1, 'medications')
            ->assertJsonPath('medications.0.name', 'Metformin')
            ->assertJsonCount(1, 'medication_records')
            ->assertJsonPath('medication_records.0.not_given_reason', 'refused')
            ->assertJsonCount(1, 'observations')
            ->assertJsonPath('observations.0.value.systolic', 130)
            ->assertJsonCount(1, 'health.allergies')
            ->assertJsonPath('health.allergies.0.name', 'Penicillin')
            ->assertJsonCount(1, 'health.conditions');

        $this->assertArrayNotHasKey('stock_on_hand', $response->json('medications.0'));
        $this->assertArrayNotHasKey('notes', $response->json('medication_records.0'));
        $this->assertArrayNotHasKey('notes', $response->json('observations.0'));
        $this->assertArrayNotHasKey('news2', $response->json('observations.0'));
    }

    public function test_family_sees_the_care_plan_in_full_except_clinical_and_discontinued_parts(): void
    {
        ['familyUser' => $familyUser, 'serviceUser' => $serviceUser, 'tenant' => $tenant] = $this->makeFamilyMember();
        $plan = CarePlan::create([
            'tenant_id' => $tenant->id, 'service_user_id' => $serviceUser->id, 'version' => 2, 'status' => 'active', 'effective_from' => '2026-05-01',
            'home_care_plan' => [
                'about_me' => '<p>Loves gardening.</p>',
                'cognitive_impairment' => '<p>Clinical assessment.</p>',
                'needs' => ['personal_care' => ['details' => '<p>Help to shower.</p>', 'consented' => true]],
            ],
        ]);
        CarePlanSection::create([
            'tenant_id' => $tenant->id, 'care_plan_id' => $plan->id, 'area' => 'personal_care', 'identified_need' => 'Help to wash',
            'goal' => 'Stay clean and comfortable', 'intervention' => 'Assist with a morning wash', 'status' => 'ongoing',
        ]);
        CarePlanSection::create([
            'tenant_id' => $tenant->id, 'care_plan_id' => $plan->id, 'area' => 'mobility', 'identified_need' => 'x',
            'goal' => 'y', 'intervention' => 'z', 'status' => 'discontinued',
        ]);

        $response = $this->actingAs($familyUser)->getJson("/api/v1/family-portal/{$serviceUser->id}");

        $response->assertOk()
            ->assertJsonPath('care_plan.home_care_plan.about_me', '<p>Loves gardening.</p>')
            ->assertJsonPath('care_plan.home_care_plan.needs.personal_care.details', '<p>Help to shower.</p>')
            ->assertJsonCount(1, 'care_plan.sections')
            ->assertJsonPath('care_plan.sections.0.intervention', 'Assist with a morning wash');
        $this->assertArrayNotHasKey('cognitive_impairment', $response->json('care_plan.home_care_plan'));
    }

    public function test_family_can_raise_a_concern_that_reaches_the_care_manager(): void
    {
        ['familyUser' => $familyUser, 'serviceUser' => $serviceUser, 'tenant' => $tenant, 'contact' => $contact] = $this->makeFamilyMember();
        $careManager = User::factory()->withRoles('Manager')->create(['tenant_id' => $tenant->id]);
        $serviceUser->update(['care_manager_id' => $careManager->id]);
        $contact->update(['relationship' => 'Daughter']);
        $otherServiceUser = ServiceUser::create(['tenant_id' => $tenant->id, 'first_name' => 'Jane', 'last_name' => 'Doe']);

        // Somebody else's complaint about the same client stays private.
        Complaint::create([
            'tenant_id' => $tenant->id, 'service_user_id' => $serviceUser->id, 'received_date' => '2026-11-01',
            'complainant_name' => 'Social worker', 'category' => 'other', 'description' => 'Raised by phone.',
            'status' => 'received', 'created_by' => $careManager->id,
        ]);

        $this->actingAs($familyUser)
            ->postJson("/api/v1/family-portal/{$serviceUser->id}/concerns", [
                'category' => 'timekeeping',
                'description' => 'The morning carer has arrived after 10am three days running.',
            ])
            ->assertCreated()
            ->assertJsonPath('data.status', 'received');

        $this->assertDatabaseHas('complaints', [
            'service_user_id' => $serviceUser->id,
            'channel' => 'online',
            'category' => 'timekeeping',
            'complainant_name' => 'Mary Chikafu',
            'complainant_relationship' => 'Daughter',
            'assigned_to' => $careManager->id,
            'created_by' => $familyUser->id,
        ]);

        $this->actingAs($familyUser)
            ->getJson("/api/v1/family-portal/{$serviceUser->id}")
            ->assertJsonCount(1, 'concerns')
            ->assertJsonPath('concerns.0.category', 'timekeeping');

        $this->actingAs($familyUser)
            ->postJson("/api/v1/family-portal/{$otherServiceUser->id}/concerns", ['category' => 'other', 'description' => 'x'])
            ->assertForbidden();

        $this->actingAs($familyUser)
            ->postJson("/api/v1/family-portal/{$serviceUser->id}/concerns", ['category' => 'not-a-category', 'description' => 'x'])
            ->assertUnprocessable();
    }
}
