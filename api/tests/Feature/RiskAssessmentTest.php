<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Assessments\Models\AssessmentResponse;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Organization\Models\Tenant;
use App\Modules\RiskAssessments\Models\RiskAssessment;
use App\Modules\RiskAssessments\Models\RiskAssessmentVersion;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Support\TenantContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class RiskAssessmentTest extends TestCase
{
    use RefreshDatabase;

    private Tenant $tenant;

    private User $author;

    private User $manager;

    private ServiceUser $client;

    protected function setUp(): void
    {
        parent::setUp();

        $this->tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'United Kingdom']);
        $this->author = $this->user('Staff Allocation', 'Alex Writer');
        $this->manager = $this->user('Manager', 'Morgan Manager');
        $this->client = ServiceUser::create(['tenant_id' => $this->tenant->id, 'first_name' => 'Sam', 'last_name' => 'Taylor']);
    }

    private function user(string $role, string $name, ?Tenant $tenant = null): User
    {
        return User::factory()->withRoles($role)->create(['tenant_id' => ($tenant ?? $this->tenant)->id, 'name' => $name]);
    }

    private function content(array $overrides = []): array
    {
        return [
            'risk_name' => 'Falls',
            'risk_triggers' => 'Getting up at night.',
            'risk_management' => 'Night light and walking frame by the bed.',
            'report' => '<h1>Background</h1><p>Two falls this year.</p>',
            ...$overrides,
        ];
    }

    private function add(array $overrides = []): int
    {
        return $this->actingAs($this->author)
            ->postJson("/api/v1/service-users/{$this->client->id}/risk-assessments", $this->content($overrides))
            ->assertCreated()
            ->json('data.id');
    }

    public function test_a_client_can_have_several_risk_assessments_kept_apart_from_assessments(): void
    {
        $this->add();
        $this->add(['risk_name' => 'Choking', 'report' => null]);

        $this->actingAs($this->manager)->getJson("/api/v1/service-users/{$this->client->id}/risk-assessments")
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.created_by_name', 'Alex Writer')
            // The list doesn't carry every report's text.
            ->assertJsonMissingPath('data.0.report');

        $this->assertSame(0, AssessmentResponse::count());
        $this->actingAs($this->manager)->getJson("/api/v1/service-users/{$this->client->id}/assessment-responses")
            ->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_the_three_structured_fields_are_required_and_the_report_is_not(): void
    {
        $url = "/api/v1/service-users/{$this->client->id}/risk-assessments";

        $this->actingAs($this->author)->postJson($url, ['report' => '<p>Only a report</p>'])
            ->assertUnprocessable()->assertJsonValidationErrors(['risk_name', 'risk_triggers', 'risk_management']);

        $this->add(['report' => '']);
    }

    public function test_saving_again_keeps_every_earlier_version_with_who_when_and_what_changed(): void
    {
        $id = $this->add();

        $this->actingAs($this->manager)->patchJson("/api/v1/risk-assessments/{$id}", $this->content([
            'base_version' => 1, 'risk_management' => 'Falls pendant worn at all times.',
        ]))->assertOk()
            ->assertJsonPath('data.version', 2)
            ->assertJsonPath('data.created_by_name', 'Alex Writer')
            ->assertJsonPath('data.updated_by_name', 'Morgan Manager');

        $this->actingAs($this->author)->patchJson("/api/v1/risk-assessments/{$id}", $this->content([
            'base_version' => 2, 'risk_management' => 'Falls pendant worn at all times.', 'report' => '<p>Rewritten.</p>',
        ]))->assertOk()->assertJsonPath('data.version', 3);

        $this->actingAs($this->manager)->getJson("/api/v1/risk-assessments/{$id}/versions")
            ->assertOk()
            ->assertJsonPath('data.*.version', [3, 2, 1])
            ->assertJsonPath('data.*.saved_by_name', ['Alex Writer', 'Morgan Manager', 'Alex Writer'])
            ->assertJsonPath('data.0.changes', ['written report'])
            ->assertJsonPath('data.1.changes', ['risk management'])
            ->assertJsonPath('data.2.changes', [])
            ->assertJsonPath('data.2.risk_management', 'Night light and walking frame by the bed.')
            ->assertJsonPath('data.2.report', '<h1>Background</h1><p>Two falls this year.</p>');

        $this->actingAs($this->author)->getJson("/api/v1/risk-assessments/{$id}")
            ->assertOk()->assertJsonPath('data.report', '<p>Rewritten.</p>');
    }

    public function test_saving_with_nothing_changed_doesnt_add_a_version(): void
    {
        $id = $this->add();

        $this->actingAs($this->author)->patchJson("/api/v1/risk-assessments/{$id}", $this->content(['base_version' => 1]))
            ->assertOk()->assertJsonPath('data.version', 1);
        $this->assertSame(1, RiskAssessmentVersion::count());
    }

    public function test_a_save_based_on_an_old_version_is_refused_rather_than_overwriting(): void
    {
        $id = $this->add();
        $this->actingAs($this->manager)->patchJson("/api/v1/risk-assessments/{$id}", $this->content(['base_version' => 1, 'risk_name' => 'Falls at night']))->assertOk();

        $response = $this->actingAs($this->author)
            ->patchJson("/api/v1/risk-assessments/{$id}", $this->content(['base_version' => 1, 'risk_name' => 'Trips']))
            ->assertConflict();
        $this->assertStringContainsString('Morgan Manager', $response->json('message'));
        $this->assertSame('Falls at night', RiskAssessment::find($id)->risk_name);
    }

    public function test_the_report_keeps_its_formatting_and_loses_anything_unsafe(): void
    {
        $id = $this->add(['report' => '<h2 style="text-align: center; position: fixed">Plan</h2>'
            .'<p><span style="font-family: Georgia, serif; font-size: 14pt; background: url(https://evil.example/x)">Text</span> <strong>bold</strong></p>'
            .'<ol><li><p>One</p></li></ol><script>alert(1)</script><p onclick="alert(1)">Click</p><img src="x" onerror="alert(1)">']);

        $report = $this->actingAs($this->author)->getJson("/api/v1/risk-assessments/{$id}")->json('data.report');

        $this->assertStringContainsString('<h2 style="text-align: center">Plan</h2>', $report);
        $this->assertStringContainsString('font-family: Georgia; font-size: 14pt', $report);
        $this->assertStringContainsString('<ol><li><p>One</p></li></ol>', $report);
        foreach (['script', 'onclick', 'onerror', 'evil.example', 'position', '<img'] as $unsafe) {
            $this->assertStringNotContainsString($unsafe, $report);
        }
    }

    public function test_it_downloads_as_a_pdf_for_any_version(): void
    {
        $id = $this->add(['report' => '<h1>Background</h1><p style="text-align: right"><span style="font-family: Courier New; font-size: 18pt">Łukasz</span></p>']);
        $this->actingAs($this->author)->patchJson("/api/v1/risk-assessments/{$id}", $this->content(['base_version' => 1]))->assertOk();

        foreach (['', '?version=1'] as $query) {
            $response = $this->actingAs($this->author)->get("/api/v1/risk-assessments/{$id}/pdf{$query}")->assertOk()->assertHeader('Content-Type', 'application/pdf');
            $this->assertStringStartsWith('%PDF-', $response->getContent());
        }
        $this->assertStringContainsString('risk-assessment-sam-taylor-falls-v1.pdf', $response->headers->get('Content-Disposition'));

        $this->actingAs($this->author)->getJson("/api/v1/risk-assessments/{$id}/pdf?version=9")->assertNotFound();
    }

    public function test_archiving_is_for_the_author_or_a_clinical_lead_and_can_be_undone(): void
    {
        $id = $this->add();
        $colleague = $this->user('Staff Allocation', 'Casey Colleague');

        $this->actingAs($colleague)->patchJson("/api/v1/risk-assessments/{$id}/archive")->assertForbidden();
        $this->actingAs($this->manager)->patchJson("/api/v1/risk-assessments/{$id}/archive")->assertOk();
        $this->actingAs($this->author)->patchJson("/api/v1/risk-assessments/{$id}", $this->content(['base_version' => 1, 'risk_name' => 'X']))->assertStatus(422);

        $this->actingAs($this->author)->patchJson("/api/v1/risk-assessments/{$id}/restore")->assertOk()->assertJsonPath('data.archived_at', null);
        $this->assertSame(1, RiskAssessmentVersion::count());
    }

    public function test_carers_and_other_organisations_cant_reach_them(): void
    {
        $otherTenant = Tenant::create(['name' => 'Tenant B', 'slug' => 'tenant-b', 'country' => 'UK']);
        $outsider = $this->user('Manager', 'Outsider', $otherTenant);
        $carer = $this->user('Carer / Domestic', 'Carer');
        $id = $this->add();

        $this->actingAs($carer)->getJson("/api/v1/service-users/{$this->client->id}/risk-assessments")->assertForbidden();
        $this->actingAs($carer)->getJson("/api/v1/risk-assessments/{$id}")->assertForbidden();

        foreach (['', '/versions', '/pdf'] as $path) {
            $this->assertContains($this->actingAs($outsider)->getJson("/api/v1/risk-assessments/{$id}{$path}")->status(), [403, 404]);
        }
        $this->assertContains(
            $this->actingAs($outsider)->patchJson("/api/v1/risk-assessments/{$id}", $this->content(['base_version' => 1, 'risk_name' => 'Hacked']))->status(),
            [403, 404],
        );

        app(TenantContext::class)->set(null);
        $this->assertSame('Falls', RiskAssessment::find($id)->risk_name);
    }

    public function test_changes_are_in_the_audit_log(): void
    {
        $id = $this->add();
        $this->actingAs($this->manager)->patchJson("/api/v1/risk-assessments/{$id}", $this->content(['base_version' => 1, 'risk_name' => 'Falls at night']))->assertOk();

        $entries = AuditLog::where('auditable_type', RiskAssessment::class)->orderBy('id')->get();
        $this->assertSame(['created', 'updated'], $entries->pluck('action')->all());
        $this->assertSame($this->manager->id, $entries[1]->user_id);
        $this->assertSame('Falls at night', $entries[1]->new_values['risk_name']);
    }
}
