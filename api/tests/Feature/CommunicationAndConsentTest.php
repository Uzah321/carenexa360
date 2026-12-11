<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\CareNotes\Models\CareNote;
use App\Modules\Consent\Models\MentalCapacityAssessment;
use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class CommunicationAndConsentTest extends TestCase
{
    use RefreshDatabase;

    private function makeClient(string $slug = 'tenant-a', string $role = 'Manager'): array
    {
        $tenant = Tenant::create(['name' => "Tenant {$slug}", 'slug' => $slug, 'country' => 'United Kingdom']);
        $user = User::factory()->withRoles($role)->create(['tenant_id' => $tenant->id]);
        $client = ServiceUser::create(['tenant_id' => $tenant->id, 'first_name' => 'Sam', 'last_name' => 'Taylor']);

        return compact('tenant', 'user', 'client');
    }

    // ---- Communication ------------------------------------------------------

    public function test_a_communication_entry_can_be_typed_without_a_recording(): void
    {
        ['user' => $user, 'client' => $client] = $this->makeClient();

        $this->actingAs($user)->postJson("/api/v1/service-users/{$client->id}/care-notes", [
            'category' => 'phone_call',
            'body' => "Neighbour rang: Sam's dentist appointment moved to Friday 10am.",
        ])->assertCreated()
            ->assertJsonPath('data.body', "Neighbour rang: Sam's dentist appointment moved to Friday 10am.")
            ->assertJsonPath('data.category', 'phone_call')
            ->assertJsonPath('data.has_audio', false);

        $note = CareNote::first();
        $this->assertNull($note->audio_path);
        $this->assertSame('Written note', $note->kindLabel());

        // There's no recording to play.
        $this->actingAs($user)->get("/api/v1/care-notes/{$note->id}/audio")->assertNotFound();
        // And deleting it doesn't trip over the missing file.
        $this->actingAs($user)->deleteJson("/api/v1/care-notes/{$note->id}")->assertNoContent();
    }

    public function test_an_entry_needs_text_or_a_recording(): void
    {
        ['user' => $user, 'client' => $client] = $this->makeClient();

        $this->actingAs($user)->postJson("/api/v1/service-users/{$client->id}/care-notes", ['category' => 'general'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['body', 'audio']);
    }

    public function test_voice_notes_still_work(): void
    {
        Storage::fake('local');
        ['user' => $user, 'client' => $client] = $this->makeClient();

        $this->actingAs($user)->post("/api/v1/service-users/{$client->id}/care-notes", [
            'audio' => UploadedFile::fake()->create('note.webm', 20, 'audio/webm'),
            'caption' => 'Handover',
        ], ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('data.has_audio', true);
    }

    // ---- Consent --------------------------------------------------------------

    public function test_consent_records_can_be_added_edited_and_listed(): void
    {
        ['user' => $user, 'client' => $client] = $this->makeClient();

        $id = $this->actingAs($user)->postJson("/api/v1/service-users/{$client->id}/consent-records", [
            'consent_type' => 'medication',
            'decision' => 'given',
            'given_by' => 'client',
            'decision_date' => '2026-12-01',
            'review_date' => '2027-06-01',
        ])->assertCreated()->json('data.id');

        $this->actingAs($user)->patchJson("/api/v1/consent-records/{$id}", [
            'consent_type' => 'medication',
            'decision' => 'withdrawn',
            'given_by' => 'lpa_attorney',
            'given_by_name' => 'Ada Taylor',
            'decision_date' => '2026-12-05',
        ])->assertOk()->assertJsonPath('data.decision', 'withdrawn');

        $this->actingAs($user)->getJson("/api/v1/service-users/{$client->id}/consent-records")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.given_by_name', 'Ada Taylor');
    }

    public function test_consent_given_by_someone_else_must_name_them(): void
    {
        ['user' => $user, 'client' => $client] = $this->makeClient();

        $this->actingAs($user)->postJson("/api/v1/service-users/{$client->id}/consent-records", [
            'consent_type' => 'finances',
            'decision' => 'given',
            'given_by' => 'court_deputy',
            'decision_date' => '2026-12-01',
        ])->assertUnprocessable()->assertJsonValidationErrors('given_by_name');
    }

    // ---- MCA ------------------------------------------------------------------

    private function assessment(array $overrides = []): array
    {
        return [
            'decision' => 'Whether to accept support with medication',
            'assessed_on' => '2026-12-01',
            'assessor_name' => 'Grace Mutasa',
            'impairment' => true,
            'impairment_details' => 'Diagnosed vascular dementia.',
            'understands' => true,
            'retains' => true,
            'weighs' => true,
            'communicates' => true,
            ...$overrides,
        ];
    }

    public function test_the_outcome_follows_the_two_stage_test(): void
    {
        ['user' => $user, 'client' => $client] = $this->makeClient();
        $url = "/api/v1/service-users/{$client->id}/mca-assessments";

        // Impaired, but able to do all four: has capacity.
        $this->actingAs($user)->postJson($url, $this->assessment())
            ->assertCreated()->assertJsonPath('data.outcome', 'has_capacity');

        // No impairment: capacity is presumed, and stage 2 isn't recorded.
        $this->actingAs($user)->postJson($url, $this->assessment(['impairment' => false, 'weighs' => false]))
            ->assertCreated()
            ->assertJsonPath('data.outcome', 'has_capacity')
            ->assertJsonPath('data.weighs', null);

        // Can't weigh up the information: lacks capacity, so a best-interests decision is needed.
        $this->actingAs($user)->postJson($url, $this->assessment(['weighs' => false]))
            ->assertUnprocessable()->assertJsonValidationErrors('best_interests_decision');

        $this->actingAs($user)->postJson($url, $this->assessment([
            'weighs' => false,
            'best_interests_decision' => 'Carers to administer from the blister pack.',
            'people_consulted' => 'Daughter, GP',
        ]))->assertCreated()->assertJsonPath('data.outcome', 'lacks_capacity');

        $this->assertSame(3, MentalCapacityAssessment::count());
    }

    public function test_with_an_impairment_every_stage_two_question_must_be_answered(): void
    {
        ['user' => $user, 'client' => $client] = $this->makeClient();

        $this->actingAs($user)->postJson(
            "/api/v1/service-users/{$client->id}/mca-assessments",
            $this->assessment(['retains' => null])
        )->assertUnprocessable()->assertJsonValidationErrors('retains');
    }

    public function test_only_care_leads_can_remove_consent_and_mca_records(): void
    {
        ['tenant' => $tenant, 'user' => $manager, 'client' => $client] = $this->makeClient();
        $senior = User::factory()->withRoles('Nurse / Senior Carer')->create(['tenant_id' => $tenant->id]);

        $id = $this->actingAs($senior)->postJson("/api/v1/service-users/{$client->id}/mca-assessments", $this->assessment())
            ->assertCreated()->json('data.id');

        $this->actingAs($senior)->deleteJson("/api/v1/mca-assessments/{$id}")->assertForbidden();
        $this->actingAs($manager)->deleteJson("/api/v1/mca-assessments/{$id}")->assertNoContent();
    }

    public function test_another_organisation_cannot_read_these_records(): void
    {
        ['user' => $user, 'client' => $client] = $this->makeClient();
        ['user' => $outsider] = $this->makeClient('tenant-b');

        $this->actingAs($user)->postJson("/api/v1/service-users/{$client->id}/consent-records", [
            'consent_type' => 'care_and_support',
            'decision' => 'given',
            'given_by' => 'client',
            'decision_date' => '2026-12-01',
        ])->assertCreated();

        $response = $this->actingAs($outsider)->getJson("/api/v1/service-users/{$client->id}/consent-records");
        $this->assertContains($response->status(), [403, 404]);
    }
}
