<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Assessments\Models\AssessmentResponse;
use App\Modules\Assessments\Models\AssessmentTemplate;
use App\Modules\CareNotes\Models\CareNote;
use App\Modules\CarePlanning\Models\CarePlan;
use App\Modules\CarePlanning\Models\CarePlanSection;
use App\Modules\Incidents\Models\Incident;
use App\Modules\MedicalHistory\Models\MedicalHistoryEntry;
use App\Modules\Medications\Models\Medication;
use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\ServiceUsers\Models\ServiceUserContact;
use App\Modules\Staff\Models\StaffProfile;
use App\Modules\Training\Models\TrainingCourse;
use App\Modules\Training\Models\TrainingRecord;
use App\Modules\Visits\Models\Visit;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

class ClientAndStaffRecordReportsTest extends TestCase
{
    use RefreshDatabase;

    private Tenant $tenant;

    private User $manager;

    protected function setUp(): void
    {
        parent::setUp();

        $this->tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'UK', 'currency' => 'GBP']);
        $this->manager = User::factory()->create(['tenant_id' => $this->tenant->id, 'name' => 'Mary Manager']);
        app(PermissionRegistrar::class)->setPermissionsTeamId($this->tenant->id);
        $this->manager->assignRole($this->role('Care Manager'));
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function role(string $name): Role
    {
        return Role::where(['name' => $name, 'tenant_id' => $this->tenant->id])->firstOrFail();
    }

    private function client(string $first, array $attributes = []): ServiceUser
    {
        return ServiceUser::create(['tenant_id' => $this->tenant->id, 'first_name' => $first, 'last_name' => 'Chikafu', ...$attributes]);
    }

    private function history(ServiceUser $client, string $category, string $name, array $attributes = []): MedicalHistoryEntry
    {
        return MedicalHistoryEntry::create(MedicalHistoryEntry::forCategory([
            'tenant_id' => $this->tenant->id, 'service_user_id' => $client->id,
            'category' => $category, 'name' => $name, ...$attributes,
        ]));
    }

    private function staff(string $name, string $role, array $profile = []): User
    {
        $user = User::factory()->create(['tenant_id' => $this->tenant->id, 'name' => $name]);
        $user->assignRole($this->role($role));
        StaffProfile::create(['tenant_id' => $this->tenant->id, 'user_id' => $user->id, 'employment_status' => 'active', ...$profile]);

        return $user;
    }

    private function report(string $key, array $params = [])
    {
        $query = http_build_query(['key' => $key, 'from' => '2026-06-01', 'to' => '2026-06-30', ...$params]);

        return $this->actingAs($this->manager)->getJson("/api/v1/reports/generate?{$query}");
    }

    // ---- Assessments -------------------------------------------------------

    private function fallsTemplate(): AssessmentTemplate
    {
        return AssessmentTemplate::create([
            'tenant_id' => $this->tenant->id, 'name' => 'Falls Risk', 'category' => 'falls_risk',
            'fields' => [
                ['key' => 'history_of_falls', 'label' => 'Falls in last year', 'type' => 'checkbox'],
                ['key' => 'balance_score', 'label' => 'Balance score', 'type' => 'score'],
                ['key' => 'hazards', 'label' => 'Hazards', 'type' => 'textarea'],
            ],
        ]);
    }

    private function assessment(AssessmentTemplate $template, ServiceUser $client, ?string $completedAt, array $answers, array $attributes = []): AssessmentResponse
    {
        return AssessmentResponse::create([
            'tenant_id' => $this->tenant->id, 'assessment_template_id' => $template->id, 'service_user_id' => $client->id,
            'answers' => $answers, 'status' => 'completed', 'completed_at' => $completedAt, 'completed_by' => $this->manager->id,
            ...$attributes,
        ]);
    }

    public function test_the_assessment_report_shows_scores_answers_and_which_is_latest(): void
    {
        $template = $this->fallsTemplate();
        $ruth = $this->client('Ruth');

        $this->assessment($template, $ruth, '2026-06-05 09:00:00', ['history_of_falls' => true, 'balance_score' => 6, 'hazards' => 'Loose rug']);
        $this->assessment($template, $ruth, '2026-06-20 09:00:00', ['history_of_falls' => false, 'balance_score' => 4, 'hazards' => '']);
        $this->assessment($template, $ruth, null, ['balance_score' => 2], ['status' => 'draft']);
        $this->assessment($template, $ruth, '2026-06-12 09:00:00', ['balance_score' => 9], ['archived_at' => now()]);
        $this->assessment($template, $ruth, '2026-05-01 09:00:00', ['balance_score' => 8]);

        $rows = collect($this->report('assessment_report')->assertOk()->assertJsonCount(2, 'rows')->json('rows'));

        $latest = $rows->first(fn ($r) => str_starts_with($r['completed'], '2026-06-20'));
        $this->assertSame('Latest', $latest['latest']);
        $this->assertSame('Balance score: 4', $latest['scores']);
        $this->assertSame('Falls in last year: No', $latest['answers']);
        $this->assertSame('Falls Risk', $latest['assessment']);
        $this->assertSame('Mary Manager', $latest['completed_by']);

        $earlier = $rows->first(fn ($r) => str_starts_with($r['completed'], '2026-06-05'));
        $this->assertSame('Superseded', $earlier['latest']);
        $this->assertSame('Falls in last year: Yes; Hazards: Loose rug', $earlier['answers']);
    }

    public function test_the_assessment_report_can_be_narrowed_to_one_client(): void
    {
        $template = $this->fallsTemplate();
        $ruth = $this->client('Ruth');
        $peter = $this->client('Peter');
        $this->assessment($template, $ruth, '2026-06-05 09:00:00', ['balance_score' => 6]);
        $this->assessment($template, $peter, '2026-06-06 09:00:00', ['balance_score' => 3]);

        $this->report('assessment_report')->assertOk()->assertJsonCount(2, 'rows');
        $this->report('assessment_report', ['service_user_id' => $peter->id])
            ->assertOk()
            ->assertJsonCount(1, 'rows')
            ->assertJsonPath('rows.0.client', 'Peter Chikafu')
            ->assertJsonPath('filters.service_user_id', $peter->id);
    }

    // ---- Medical history ---------------------------------------------------

    public function test_the_medical_condition_summary_lists_conditions_and_disabilities_current_first(): void
    {
        $ruth = $this->client('Ruth');
        $this->history($ruth, 'condition', 'Type 2 diabetes', ['started_on' => '2019-03-01', 'provider' => 'Dr Moyo']);
        $this->history($ruth, 'mental_health', 'Depression', ['status' => 'resolved']);
        $this->history($ruth, 'disability', 'Hearing loss', ['notes' => 'Speak on her left side']);
        $this->history($ruth, 'allergy', 'Penicillin');
        $this->history($ruth, 'immunisation', 'Flu');

        $rows = collect($this->report('medical_conditions')->assertOk()->json('rows'));

        $this->assertSame(['Hearing loss', 'Type 2 diabetes', 'Depression'], $rows->pluck('condition')->all());
        $diabetes = $rows->firstWhere('condition', 'Type 2 diabetes');
        $this->assertSame('Active', $diabetes['status']);
        $this->assertSame('2019-03-01', $diabetes['since']);
        $this->assertSame('Dr Moyo', $diabetes['diagnosed_by']);
        $this->assertSame('Ongoing', $rows->firstWhere('condition', 'Hearing loss')['status']);
    }

    public function test_discharged_clients_are_left_off_the_register_reports_unless_chosen(): void
    {
        $ruth = $this->client('Ruth');
        $former = $this->client('Grace', ['status' => 'discharged']);
        $this->history($ruth, 'condition', 'Asthma');
        $this->history($former, 'condition', 'COPD');
        $this->history($former, 'immunisation', 'Flu', ['started_on' => '2025-10-01']);

        $this->assertSame(['Asthma'], collect($this->report('medical_conditions')->json('rows'))->pluck('condition')->all());
        $this->report('vaccinations')->assertOk()->assertJsonCount(0, 'rows');

        $this->assertSame(['COPD'], collect($this->report('medical_conditions', ['service_user_id' => $former->id])->json('rows'))->pluck('condition')->all());
        $this->report('vaccinations', ['service_user_id' => $former->id])->assertOk()->assertJsonCount(1, 'rows');
    }

    public function test_vaccination_records_are_grouped_by_vaccine_newest_first(): void
    {
        $ruth = $this->client('Ruth');
        $peter = $this->client('Peter');
        $this->history($ruth, 'immunisation', 'Flu', ['started_on' => '2025-10-01', 'provider' => 'Boots pharmacy']);
        $this->history($ruth, 'immunisation', 'Covid-19', ['started_on' => '2025-09-01']);
        $this->history($peter, 'immunisation', 'Flu', ['started_on' => '2025-10-15']);
        $this->history($peter, 'condition', 'Asthma');

        $rows = collect($this->report('vaccinations')->assertOk()->json('rows'));

        $this->assertSame(
            ['Covid-19 Ruth Chikafu', 'Flu Peter Chikafu', 'Flu Ruth Chikafu'],
            $rows->map(fn ($r) => "{$r['vaccine']} {$r['client']}")->all()
        );
        $this->assertSame('Boots pharmacy', $rows->last()['given_by']);
        $this->assertSame('2025-10-01', $rows->last()['date_given']);
    }

    // ---- Detailed care report ----------------------------------------------

    public function test_the_detailed_care_report_needs_a_client(): void
    {
        $this->report('detailed_care_report')->assertStatus(422);
    }

    public function test_the_detailed_care_report_covers_the_persons_record_and_the_period(): void
    {
        Carbon::setTestNow('2026-06-15 12:00:00');

        $ruth = $this->client('Ruth', [
            'date_of_birth' => '1940-02-10', 'nhs_number' => '943 476 5919', 'resuscitation_status' => 'dnacpr',
            'communication_needs' => 'Wears hearing aids',
        ]);
        $carer = User::factory()->create(['tenant_id' => $this->tenant->id, 'name' => 'Amy Carer']);

        $this->history($ruth, 'allergy', 'Penicillin', ['severity' => 'severe', 'reaction' => 'Rash']);
        ServiceUserContact::create(['tenant_id' => $this->tenant->id, 'service_user_id' => $ruth->id, 'type' => 'next_of_kin', 'name' => 'Tendai Chikafu', 'relationship' => 'Son', 'phone' => '07700 900123']);
        $plan = CarePlan::create(['tenant_id' => $this->tenant->id, 'service_user_id' => $ruth->id, 'version' => 2, 'status' => 'active', 'effective_from' => '2026-05-01']);
        CarePlanSection::create(['tenant_id' => $this->tenant->id, 'care_plan_id' => $plan->id, 'area' => 'personal_care', 'identified_need' => 'Help to wash', 'goal' => 'Stay clean and comfortable', 'intervention' => 'Assist with a morning wash']);
        Medication::create(['tenant_id' => $this->tenant->id, 'service_user_id' => $ruth->id, 'name' => 'Metformin', 'strength' => '500mg', 'dose' => '1 tablet', 'frequency' => 'Twice daily', 'start_date' => '2026-01-01', 'status' => 'active']);
        $this->assessment($this->fallsTemplate(), $ruth, '2026-03-01 09:00:00', ['balance_score' => 5]);
        Visit::create(['tenant_id' => $this->tenant->id, 'service_user_id' => $ruth->id, 'carer_id' => $carer->id, 'visit_date' => '2026-06-10', 'start_time' => '08:00', 'end_time' => '08:30', 'status' => 'completed', 'notes' => 'Ruth was in good spirits']);
        Visit::create(['tenant_id' => $this->tenant->id, 'service_user_id' => $ruth->id, 'carer_id' => $carer->id, 'visit_date' => '2026-06-11', 'start_time' => '08:00', 'end_time' => '08:30', 'status' => 'missed']);
        Incident::create(['tenant_id' => $this->tenant->id, 'service_user_id' => $ruth->id, 'type' => 'fall', 'severity' => 'medium', 'description' => 'Slipped in the bathroom', 'reported_by' => $carer->id]);
        CareNote::create(['tenant_id' => $this->tenant->id, 'service_user_id' => $ruth->id, 'author_id' => $carer->id, 'audio_path' => 'care-notes/a.webm', 'caption' => 'Ate all her lunch']);

        // Someone else's record mustn't leak in.
        $peter = $this->client('Peter');
        Incident::create(['tenant_id' => $this->tenant->id, 'service_user_id' => $peter->id, 'type' => 'fall', 'severity' => 'low', 'description' => 'Peter tripped']);

        $response = $this->report('detailed_care_report', ['service_user_id' => $ruth->id])->assertOk()
            ->assertJsonPath('title', 'Detailed Care Report');
        $rows = collect($response->json('rows'));
        $find = fn (string $section, string $item) => $rows->first(fn ($r) => $r['section'] === $section && str_contains($r['item'], $item));

        $this->assertSame(
            ['Personal details', 'Contacts', 'Medical history', 'Care plan', 'Current medication', 'Latest assessments', 'Visits in period', 'Incidents in period', 'Notes in period'],
            $rows->pluck('section')->unique()->values()->all()
        );
        $this->assertStringContainsString('age 86', $find('Personal details', 'Date of birth')['details']);
        $this->assertSame('DNACPR in place', $find('Personal details', 'Resuscitation')['details']);
        $this->assertSame('Penicillin', $find('Personal details', 'Allergies')['details']);
        $this->assertStringContainsString('07700 900123', $find('Contacts', 'Tendai Chikafu')['details']);
        $this->assertStringContainsString('Reaction: Rash', $find('Medical history', 'Penicillin')['details']);
        $this->assertStringContainsString('Assist with a morning wash', $find('Care plan', 'Personal care')['details']);
        $this->assertStringContainsString('Twice daily', $find('Current medication', 'Metformin')['details']);
        $this->assertStringContainsString('Balance score: 5', $find('Latest assessments', 'Falls Risk')['details']);
        $this->assertSame('2 visits: 1 completed, 1 missed', $find('Visits in period', 'Visits')['details']);
        $this->assertSame('Amy Carer (2)', $find('Visits in period', 'Carers')['details']);
        $this->assertStringContainsString('Slipped in the bathroom', $find('Incidents in period', 'Fall')['details']);
        $this->assertSame(['Ruth was in good spirits', 'Ate all her lunch'], $rows->where('section', 'Notes in period')->pluck('details')->values()->all());
        $this->assertFalse($rows->contains(fn ($r) => str_contains($r['details'], 'Peter tripped')));
    }

    public function test_another_organisations_client_cannot_be_reported_on(): void
    {
        $other = Tenant::create(['name' => 'Tenant B', 'slug' => 'tenant-b', 'country' => 'UK']);
        $outsider = ServiceUser::create(['tenant_id' => $other->id, 'first_name' => 'Zed', 'last_name' => 'Other']);

        $status = $this->report('detailed_care_report', ['service_user_id' => $outsider->id])->status();

        $this->assertContains($status, [403, 404]);
    }

    // ---- Staff -------------------------------------------------------------

    public function test_the_carer_detail_report_lists_staff_with_their_training(): void
    {
        $amy = $this->staff('Amy Carer', 'Carer / Support Worker', [
            'job_title' => 'Care Assistant', 'employee_number' => 'E012', 'employment_start_date' => now()->subYears(2)->toDateString(),
            'skills' => ['Dementia care', 'Hoist'],
        ]);
        $gone = $this->staff('Gone Carer', 'Carer / Support Worker');
        $gone->delete();

        $handling = TrainingCourse::create(['tenant_id' => $this->tenant->id, 'name' => 'Manual Handling']);
        $firstAid = TrainingCourse::create(['tenant_id' => $this->tenant->id, 'name' => 'First Aid']);
        // An old, expired record that's since been renewed counts once, by its renewal.
        TrainingRecord::create(['tenant_id' => $this->tenant->id, 'user_id' => $amy->id, 'training_course_id' => $handling->id, 'completed_date' => now()->subYears(2), 'expiry_date' => now()->subYear()->toDateString()]);
        TrainingRecord::create(['tenant_id' => $this->tenant->id, 'user_id' => $amy->id, 'training_course_id' => $handling->id, 'completed_date' => now()->subMonth(), 'expiry_date' => now()->addYear()->toDateString()]);
        TrainingRecord::create(['tenant_id' => $this->tenant->id, 'user_id' => $amy->id, 'training_course_id' => $firstAid->id, 'completed_date' => now()->subYears(4), 'expiry_date' => now()->subYear()->toDateString()]);

        $response = $this->report('carer_detail')->assertOk()->assertJsonCount(1, 'rows');

        $response->assertJsonPath('rows.0.name', 'Amy Carer')
            ->assertJsonPath('rows.0.employee_number', 'E012')
            ->assertJsonPath('rows.0.job_title', 'Care Assistant')
            ->assertJsonPath('rows.0.skills', 'Dementia care, Hoist')
            ->assertJsonPath('rows.0.training', '1 valid, 1 expired')
            ->assertJsonPath('rows.0.last_login', 'Never');
        $this->assertStringStartsWith('2 years', $response->json('rows.0.length_of_service'));
    }

    public function test_the_carer_role_report_shows_each_persons_system_role(): void
    {
        $this->staff('Amy Carer', 'Carer / Support Worker', ['job_title' => 'Care Assistant']);
        $this->staff('Bob Lead', 'Care Manager', ['job_title' => 'Field Supervisor']);

        $rows = $this->report('carer_roles')->assertOk()->json('rows');

        $this->assertSame(['Care Manager', 'Carer / Support Worker'], array_column($rows, 'role'));
        $this->assertSame(['Bob Lead', 'Amy Carer'], array_column($rows, 'name'));
        $this->assertSame('Field Supervisor', $rows[0]['job_title']);
        $this->assertSame('Off', $rows[0]['two_step']);
    }
}
