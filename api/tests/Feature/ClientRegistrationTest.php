<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Documents\Models\Document;
use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\Concerns\RegistersClients;
use Tests\TestCase;

/** The Care Pathway, DNACPR and address rules on adding and editing a client. */
class ClientRegistrationTest extends TestCase
{
    use RefreshDatabase, RegistersClients;

    private Tenant $tenant;

    private User $manager;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('local');
        $this->tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'United Kingdom']);
        $this->manager = User::factory()->withRoles('Manager')->create(['tenant_id' => $this->tenant->id, 'name' => 'Pat Lee']);
    }

    /** A client from before any of these rules, with nothing filled in. */
    private function existingClient(array $attributes = []): ServiceUser
    {
        return ServiceUser::create(['tenant_id' => $this->tenant->id, 'first_name' => 'Sam', 'last_name' => 'Taylor', ...$attributes]);
    }

    private function upload(string $url, array $data): TestResponse
    {
        return $this->actingAs($this->manager)->post($url, $data, ['Accept' => 'application/json']);
    }

    private function form(string $name = 'dnacpr.pdf'): UploadedFile
    {
        return UploadedFile::fake()->create($name, 100, 'application/pdf');
    }

    // ---- Care Pathway ---------------------------------------------------------

    public function test_a_client_cant_be_added_without_every_part_of_the_care_pathway(): void
    {
        $this->actingAs($this->manager)->postJson('/api/v1/service-users', [
            'first_name' => 'Ruth', 'last_name' => 'Chikafu', 'resuscitation_status' => 'not_confirmed',
        ])->assertUnprocessable()->assertJsonValidationErrors(array_keys(ServiceUser::CARE_PATHWAY_FIELDS));

        $this->actingAs($this->manager)->postJson('/api/v1/service-users', $this->registration(['dietary_needs' => '   ']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['dietary_needs' => 'Care Pathway: Nutrition and hydration is required.'])
            ->assertJsonMissingValidationErrors('mobility_notes');

        $this->assertSame(0, ServiceUser::count());

        $this->actingAs($this->manager)->postJson('/api/v1/service-users', $this->registration())->assertCreated();
    }

    public function test_saving_an_existing_clients_record_needs_a_complete_care_pathway(): void
    {
        $client = $this->existingClient();
        $url = "/api/v1/service-users/{$client->id}";

        // Their details, or only part of the pathway: refused.
        $this->actingAs($this->manager)->patchJson($url, ['first_name' => 'Samuel'])
            ->assertUnprocessable()->assertJsonValidationErrors('communication_needs');
        $this->actingAs($this->manager)->patchJson($url, ['dietary_needs' => 'Soft food'])
            ->assertUnprocessable()->assertJsonMissingValidationErrors('dietary_needs')->assertJsonValidationErrors('mobility_notes');

        $this->actingAs($this->manager)->patchJson($url, ['first_name' => 'Samuel', ...$this->carePathway()])->assertOk();

        // Once it's there it doesn't have to be sent again, but can't be blanked.
        $this->actingAs($this->manager)->patchJson($url, ['first_name' => 'Sammy'])->assertOk();
        $this->actingAs($this->manager)->patchJson($url, ['mobility_notes' => ''])
            ->assertUnprocessable()->assertJsonValidationErrors('mobility_notes');
    }

    public function test_day_to_day_changes_still_work_for_clients_registered_before_the_rules(): void
    {
        $client = $this->existingClient();
        $url = "/api/v1/service-users/{$client->id}";

        foreach ([
            ['status' => 'discharged'],
            ['latitude' => 53.58, 'longitude' => -2.39, 'geofence_radius_meters' => 80],
            ['no_known_allergies' => true],
            ['care_manager_id' => $this->manager->id],
            ['medication_storage' => 'Kitchen cupboard'],
            ['smoking_status' => 'never'],
        ] as $change) {
            $this->actingAs($this->manager)->patchJson($url, $change)->assertOk();
        }
    }

    // ---- DNACPR ---------------------------------------------------------------

    public function test_a_client_cant_be_added_without_a_dnacpr_status(): void
    {
        $this->actingAs($this->manager)->postJson('/api/v1/service-users', $this->registration(['resuscitation_status' => null]))
            ->assertUnprocessable()->assertJsonValidationErrors('resuscitation_status');

        foreach (['for_resuscitation', 'not_confirmed'] as $status) {
            $this->actingAs($this->manager)->postJson('/api/v1/service-users', $this->registration(['resuscitation_status' => $status]))
                ->assertCreated()
                ->assertJsonPath('data.resuscitation_status', $status)
                ->assertJsonPath('data.dnacpr_document', null);
        }
    }

    public function test_adding_a_client_with_a_dnacpr_decision_needs_the_form_and_records_who_and_when(): void
    {
        $this->actingAs($this->manager)->postJson('/api/v1/service-users', $this->registration(['resuscitation_status' => 'dnacpr']))
            ->assertUnprocessable()->assertJsonValidationErrors('dnacpr_document');
        $this->assertSame(0, ServiceUser::count());

        $this->upload('/api/v1/service-users', $this->registration(['resuscitation_status' => 'dnacpr', 'dnacpr_document' => $this->form()]))
            ->assertCreated()
            ->assertJsonPath('data.resuscitation_status', 'dnacpr')
            ->assertJsonPath('data.resuscitation_recorded_by_name', 'Pat Lee')
            ->assertJsonPath('data.dnacpr_document.original_filename', 'dnacpr.pdf')
            ->assertJsonPath('data.dnacpr_document.uploaded_by_name', 'Pat Lee')
            ->assertJsonPath('data.dnacpr_document.category', 'DNACPR / ReSPECT');

        $document = Document::sole();
        $this->assertNotNull($document->created_at);
        Storage::disk('local')->assertExists($document->path);
    }

    public function test_the_form_must_be_a_pdf_or_an_image(): void
    {
        $client = $this->existingClient();

        $this->upload("/api/v1/service-users/{$client->id}", [
            '_method' => 'PATCH',
            'resuscitation_status' => 'dnacpr',
            'dnacpr_document' => UploadedFile::fake()->create('form.docx', 10, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
        ])->assertUnprocessable()->assertJsonValidationErrors('dnacpr_document');

        $this->upload("/api/v1/service-users/{$client->id}/documents", [
            'category' => 'DNACPR / ReSPECT', 'file' => UploadedFile::fake()->create('form.docx', 10),
        ])->assertUnprocessable()->assertJsonValidationErrors('file');

        $this->upload("/api/v1/service-users/{$client->id}", [
            '_method' => 'PATCH', 'resuscitation_status' => 'dnacpr', 'dnacpr_document' => UploadedFile::fake()->image('form.jpg'),
        ])->assertOk()->assertJsonPath('data.dnacpr_document.original_filename', 'form.jpg');
    }

    public function test_a_form_from_an_earlier_decision_doesnt_support_a_new_one(): void
    {
        $client = $this->existingClient();
        $url = "/api/v1/service-users/{$client->id}";

        $this->upload($url, ['_method' => 'PATCH', 'resuscitation_status' => 'dnacpr', 'dnacpr_document' => $this->form('first.pdf')])->assertOk();

        // Unrelated edits while it's in place don't ask for the form again.
        $this->actingAs($this->manager)->patchJson($url, ['resuscitation_status' => 'dnacpr', 'alcohol_intake' => 'None'])
            ->assertOk()->assertJsonPath('data.dnacpr_document.original_filename', 'first.pdf');

        $this->travel(5)->minutes();
        $this->actingAs($this->manager)->patchJson($url, ['resuscitation_status' => 'for_resuscitation'])
            ->assertOk()->assertJsonPath('data.dnacpr_document', null);

        $this->travel(5)->minutes();
        $this->actingAs($this->manager)->patchJson($url, ['resuscitation_status' => 'dnacpr'])
            ->assertUnprocessable()->assertJsonValidationErrors('dnacpr_document');

        // Uploaded on the Documents tab since then: that one does count.
        $this->upload("{$url}/documents", ['category' => 'DNACPR / ReSPECT', 'file' => $this->form('second.pdf')])->assertCreated();
        $this->actingAs($this->manager)->patchJson($url, ['resuscitation_status' => 'dnacpr'])
            ->assertOk()->assertJsonPath('data.dnacpr_document.original_filename', 'second.pdf');

        $this->assertSame(2, Document::count());
    }

    public function test_a_decision_recorded_before_forms_were_required_can_have_one_added_later(): void
    {
        $client = $this->existingClient(['resuscitation_status' => 'dnacpr']);
        $url = "/api/v1/service-users/{$client->id}";

        $this->actingAs($this->manager)->getJson($url)
            ->assertOk()->assertJsonPath('data.resuscitation_status', 'dnacpr')->assertJsonPath('data.dnacpr_document', null);

        $this->upload("{$url}/documents", ['category' => 'DNACPR / ReSPECT', 'file' => $this->form()])->assertCreated();

        $this->actingAs($this->manager)->getJson($url)->assertJsonPath('data.dnacpr_document.original_filename', 'dnacpr.pdf');
    }

    public function test_the_form_behind_a_current_decision_cant_be_deleted_but_a_replaced_one_can(): void
    {
        $client = $this->existingClient();
        $url = "/api/v1/service-users/{$client->id}";

        $first = $this->upload($url, ['_method' => 'PATCH', 'resuscitation_status' => 'dnacpr', 'dnacpr_document' => $this->form('old.pdf')])
            ->json('data.dnacpr_document.id');
        $this->actingAs($this->manager)->deleteJson("/api/v1/documents/{$first}")->assertUnprocessable();

        $this->upload($url, ['_method' => 'PATCH', 'resuscitation_status' => 'dnacpr', 'dnacpr_document' => $this->form('new.pdf')])
            ->assertOk()->assertJsonPath('data.dnacpr_document.original_filename', 'new.pdf');
        $this->actingAs($this->manager)->deleteJson("/api/v1/documents/{$first}")->assertNoContent();
    }

    public function test_the_form_opens_in_the_browser_for_authorised_staff_only(): void
    {
        $otherTenant = Tenant::create(['name' => 'Tenant B', 'slug' => 'tenant-b', 'country' => 'UK']);
        $outsider = User::factory()->withRoles('Manager')->create(['tenant_id' => $otherTenant->id]);
        $carer = User::factory()->withRoles('Carer / Domestic')->create(['tenant_id' => $this->tenant->id]);
        $client = $this->existingClient();

        $id = $this->upload("/api/v1/service-users/{$client->id}", [
            '_method' => 'PATCH', 'resuscitation_status' => 'dnacpr', 'dnacpr_document' => UploadedFile::fake()->image('form.png'),
        ])->json('data.dnacpr_document.id');

        $response = $this->actingAs($this->manager)->get("/api/v1/documents/{$id}/view")->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertSame('image/png', $response->headers->get('Content-Type'));
        $this->assertStringStartsWith('inline', $response->headers->get('Content-Disposition'));

        $this->actingAs($carer)->getJson("/api/v1/documents/{$id}/view")->assertForbidden();
        $this->assertContains($this->actingAs($outsider)->getJson("/api/v1/documents/{$id}/view")->status(), [403, 404]);
    }

    public function test_a_file_that_could_run_in_the_browser_is_never_shown_inline(): void
    {
        $client = $this->existingClient();
        // Claims to be a PDF; is a web page.
        $id = $this->upload("/api/v1/service-users/{$client->id}/documents", [
            'file' => UploadedFile::fake()->createWithContent('letter.pdf', '<html><body><script>alert(1)</script></body></html>'),
        ])->assertCreated()->json('data.id');

        $this->actingAs($this->manager)->getJson("/api/v1/documents/{$id}/view")->assertStatus(415);
        $this->actingAs($this->manager)->get("/api/v1/documents/{$id}/download")->assertOk();
    }

    // ---- Address --------------------------------------------------------------

    public function test_the_address_is_built_from_its_parts(): void
    {
        $id = $this->actingAs($this->manager)->postJson('/api/v1/service-users', $this->registration([
            'address_line_1' => '14 Example Way', 'town' => 'Bolton', 'county' => '', 'postcode' => 'bl25ee',
        ]))->assertCreated()
            ->assertJsonPath('data.address', '14 Example Way, Bolton, BL2 5EE')
            ->assertJsonPath('data.postcode', 'BL2 5EE')
            ->json('data.id');

        $this->actingAs($this->manager)->patchJson("/api/v1/service-users/{$id}", ['address_line_2' => 'Flat 2'])
            ->assertOk()->assertJsonPath('data.address', '14 Example Way, Flat 2, Bolton, BL2 5EE');
    }

    public function test_an_address_saved_before_it_had_parts_is_left_as_it_was(): void
    {
        $client = $this->existingClient(['address' => "12 Example Ave\nHarare"]);

        $this->actingAs($this->manager)->patchJson("/api/v1/service-users/{$client->id}", ['phone' => '0771 000 000'])
            ->assertOk()
            ->assertJsonPath('data.address', "12 Example Ave\nHarare")
            ->assertJsonPath('data.address_line_1', null);
    }
}
