<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\RegistersClients;
use Tests\TestCase;

/** The "My Essential Information" profile: its fields, photo and contacts. */
class ClientProfileTest extends TestCase
{
    use RefreshDatabase, RegistersClients;

    private function makeClient(string $slug = 'tenant-a'): array
    {
        $tenant = Tenant::create(['name' => "Tenant {$slug}", 'slug' => $slug, 'country' => 'United Kingdom']);
        $manager = User::factory()->withRoles('Manager')->create(['tenant_id' => $tenant->id]);
        $client = ServiceUser::create(['tenant_id' => $tenant->id, 'first_name' => 'Sam', 'last_name' => 'Taylor']);

        return compact('tenant', 'manager', 'client');
    }

    public function test_the_essential_information_fields_are_saved_and_returned(): void
    {
        ['manager' => $manager, 'client' => $client] = $this->makeClient();

        $this->actingAs($manager)->patchJson("/api/v1/service-users/{$client->id}", [
            'pronouns' => 'They/Them',
            'ethnicity' => 'White British',
            'interpreter_needs' => 'None',
            'religious_background' => 'Quaker',
            'living_arrangements' => 'Lives with a friend',
            ...$this->carePathway(['personal_care_needs' => 'Prefers a shower to a bath.']),
            'medication_storage' => 'In the bathroom cabinet.',
            'medication_how_taken' => 'With a glass of milk.',
            'medication_support' => 'A reminder each morning.',
            'medication_frequency' => 'Please refer to my medication list/eMAR',
            'carer_preferences' => 'The same carer where possible.',
            'visit_pattern' => 'One visit each morning.',
            'carers_per_visit' => 2,
            'carers_per_visit_notes' => 'Second carer for shopping trips.',
            'immediate_risks' => ['Falls', 'Choking'],
        ])->assertOk()
            ->assertJsonPath('data.pronouns', 'They/Them')
            ->assertJsonPath('data.carers_per_visit', 2)
            ->assertJsonPath('data.immediate_risks', ['Falls', 'Choking'])
            ->assertJsonPath('data.photo_url', null);

        $this->assertSame('Lives with a friend', $client->fresh()->living_arrangements);
    }

    public function test_carers_per_visit_is_bounded(): void
    {
        ['manager' => $manager, 'client' => $client] = $this->makeClient();

        $this->actingAs($manager)->patchJson("/api/v1/service-users/{$client->id}", ['carers_per_visit' => 0])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('carers_per_visit');
    }

    public function test_a_photo_can_be_uploaded_replaced_viewed_and_removed(): void
    {
        Storage::fake('local');
        ['manager' => $manager, 'client' => $client] = $this->makeClient();

        $first = $this->actingAs($manager)->post(
            "/api/v1/service-users/{$client->id}/photo",
            ['photo' => UploadedFile::fake()->image('sam.jpg', 200, 200)],
            ['Accept' => 'application/json'],
        )->assertOk();
        $firstPath = $client->fresh()->photo_path;
        $this->assertNotNull($first->json('data.photo_url'));
        Storage::disk('local')->assertExists($firstPath);

        $this->actingAs($manager)->get("/api/v1/service-users/{$client->id}/photo")->assertOk();

        // A new photo replaces the old file rather than leaving it behind.
        $this->actingAs($manager)->post(
            "/api/v1/service-users/{$client->id}/photo",
            ['photo' => UploadedFile::fake()->image('sam-2.png', 200, 200)],
            ['Accept' => 'application/json'],
        )->assertOk();
        $secondPath = $client->fresh()->photo_path;
        $this->assertNotSame($firstPath, $secondPath);
        Storage::disk('local')->assertMissing($firstPath);

        $this->actingAs($manager)->deleteJson("/api/v1/service-users/{$client->id}/photo")
            ->assertOk()
            ->assertJsonPath('data.photo_url', null);
        Storage::disk('local')->assertMissing($secondPath);
        $this->actingAs($manager)->get("/api/v1/service-users/{$client->id}/photo")->assertNotFound();
    }

    public function test_only_images_are_accepted_as_a_photo(): void
    {
        Storage::fake('local');
        ['manager' => $manager, 'client' => $client] = $this->makeClient();

        $this->actingAs($manager)->post(
            "/api/v1/service-users/{$client->id}/photo",
            ['photo' => UploadedFile::fake()->create('notes.pdf', 10, 'application/pdf')],
            ['Accept' => 'application/json'],
        )->assertUnprocessable()->assertJsonValidationErrors('photo');
    }

    public function test_another_organisation_cannot_see_or_change_the_photo(): void
    {
        Storage::fake('local');
        ['client' => $client] = $this->makeClient();
        ['manager' => $otherManager] = $this->makeClient('tenant-b');

        $client->update(['photo_path' => 'service-user-photos/x/y.jpg']);
        Storage::disk('local')->put('service-user-photos/x/y.jpg', 'image');

        // Row-level security can hide the client entirely (404) before the
        // controller's own tenant check (403) runs; either refuses.
        $view = $this->actingAs($otherManager)->get("/api/v1/service-users/{$client->id}/photo");
        $this->assertContains($view->status(), [403, 404]);
        $remove = $this->actingAs($otherManager)->deleteJson("/api/v1/service-users/{$client->id}/photo");
        $this->assertContains($remove->status(), [403, 404]);
        Storage::disk('local')->assertExists('service-user-photos/x/y.jpg');
    }

    public function test_contacts_hold_the_extra_details_and_can_be_edited(): void
    {
        ['manager' => $manager, 'client' => $client] = $this->makeClient();

        $contactId = $this->actingAs($manager)->postJson("/api/v1/service-users/{$client->id}/contacts", [
            'type' => 'social_worker',
            'name' => 'Ada Brown',
            'organisation' => 'Buckinghamshire Council',
            'mobile' => '07700 900123',
            'is_emergency_contact' => false,
        ])->assertCreated()
            ->assertJsonPath('data.organisation', 'Buckinghamshire Council')
            ->json('data.id');

        $this->actingAs($manager)->patchJson("/api/v1/service-users/{$client->id}/contacts/{$contactId}", [
            'type' => 'next_of_kin',
            'name' => 'Ada Brown',
            'relationship' => 'Sister',
            'is_emergency_contact' => true,
            'is_key_holder' => true,
            'lasting_power_of_attorney' => 'health_and_welfare',
        ])->assertOk()
            ->assertJsonPath('data.type', 'next_of_kin')
            ->assertJsonPath('data.is_key_holder', true)
            ->assertJsonPath('data.lasting_power_of_attorney', 'health_and_welfare');

        $this->assertSame(1, $client->contacts()->emergency()->count());
    }

    public function test_a_contact_of_another_client_cannot_be_edited_through_this_one(): void
    {
        ['tenant' => $tenant, 'manager' => $manager, 'client' => $client] = $this->makeClient();
        $other = ServiceUser::create(['tenant_id' => $tenant->id, 'first_name' => 'Ann', 'last_name' => 'Lee']);
        $contact = $other->contacts()->create(['tenant_id' => $tenant->id, 'type' => 'family', 'name' => 'Bob Lee']);

        $this->actingAs($manager)->patchJson("/api/v1/service-users/{$client->id}/contacts/{$contact->id}", [
            'type' => 'family',
            'name' => 'Changed',
        ])->assertNotFound();

        $this->assertSame('Bob Lee', $contact->fresh()->name);
    }
}
