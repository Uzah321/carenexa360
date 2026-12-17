<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Organization\Models\Tenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class AddressLookupTest extends TestCase
{
    use RefreshDatabase;

    private User $manager;

    protected function setUp(): void
    {
        parent::setUp();

        Http::preventStrayRequests();
        config(['services.ideal_postcodes.key' => null]);
        $tenant = Tenant::create(['name' => 'Tenant A', 'slug' => 'tenant-a', 'country' => 'United Kingdom']);
        $this->manager = User::factory()->withRoles('Manager')->create(['tenant_id' => $tenant->id]);
    }

    private function postcodeFound(array $overrides = [])
    {
        return Http::response(['status' => 200, 'result' => [
            'postcode' => 'BL2 5EE', 'latitude' => 53.587104, 'longitude' => -2.39074, 'region' => 'North West',
            'bua' => 'Bolton (Bolton)', 'parish' => 'Bolton, unparished area', 'admin_district' => 'Bolton', 'admin_county' => null,
            ...$overrides,
        ]]);
    }

    private function address(string $line1, array $overrides = []): array
    {
        return [
            'line_1' => $line1, 'line_2' => '', 'line_3' => '', 'post_town' => 'BOLTON', 'county' => 'Greater Manchester',
            'postcode' => 'BL2 5EE', 'latitude' => 53.5871, 'longitude' => -2.3907, ...$overrides,
        ];
    }

    private function find(string $postcode)
    {
        return $this->actingAs($this->manager)->getJson('/api/v1/address-lookup/postcode?postcode='.urlencode($postcode));
    }

    public function test_without_a_key_a_postcode_gives_the_town_and_map_position(): void
    {
        Http::fake(['api.postcodes.io/*' => $this->postcodeFound()]);

        $this->find('bl25ee')->assertOk()
            ->assertJsonPath('data.postcode', 'BL2 5EE')
            ->assertJsonPath('data.town', 'Bolton')
            ->assertJsonPath('data.latitude', 53.587104)
            ->assertJsonPath('data.has_address_list', false)
            ->assertJsonPath('data.addresses', []);
    }

    public function test_with_a_key_it_lists_every_address_and_only_looks_it_up_once(): void
    {
        config(['services.ideal_postcodes.key' => 'ak_secret']);
        Http::fake([
            'api.postcodes.io/*' => $this->postcodeFound(),
            'api.ideal-postcodes.co.uk/*' => Http::response(['code' => 2000, 'message' => 'Success', 'result' => [
                $this->address('1 Example Street'),
                $this->address('Flat 2', ['line_2' => 'The Old Mill', 'line_3' => 'Example Street', 'post_town' => 'STOKE-ON-TRENT']),
            ]]),
        ]);

        $this->find('BL2 5EE')->assertOk()
            ->assertJsonPath('data.has_address_list', true)
            ->assertJsonCount(2, 'data.addresses')
            ->assertJsonPath('data.addresses.0.address_line_1', '1 Example Street')
            ->assertJsonPath('data.addresses.0.address_line_2', null)
            ->assertJsonPath('data.addresses.0.town', 'Bolton')
            ->assertJsonPath('data.addresses.1.label', 'Flat 2, The Old Mill, Example Street')
            ->assertJsonPath('data.addresses.1.address_line_2', 'The Old Mill, Example Street')
            ->assertJsonPath('data.addresses.1.town', 'Stoke-on-Trent');
        $this->find('BL2 5EE')->assertOk()->assertJsonCount(2, 'data.addresses');

        $this->assertCount(1, Http::recorded(fn (Request $request) => str_contains($request->url(), 'ideal-postcodes')));
        Http::assertSent(fn (Request $request) => $request->hasHeader('Authorization', 'api_key="ak_secret"') && ! str_contains($request->url(), 'ak_secret'));
    }

    public function test_it_falls_back_when_the_address_list_is_out_of_credit(): void
    {
        config(['services.ideal_postcodes.key' => 'ak_secret']);
        Http::fake([
            'api.postcodes.io/*' => $this->postcodeFound(),
            'api.ideal-postcodes.co.uk/*' => Http::response(['code' => 4020, 'message' => 'Key balance depleted'], 402),
        ]);

        $this->find('BL2 5EE')->assertOk()->assertJsonPath('data.town', 'Bolton')->assertJsonPath('data.has_address_list', false);
    }

    public function test_bad_unknown_and_unavailable_postcodes_each_say_so(): void
    {
        $this->find('Bolton')->assertUnprocessable()->assertJsonValidationErrors(['postcode' => 'Enter a full UK postcode']);

        Http::fake([
            'api.postcodes.io/postcodes/ZZ1*' => Http::response(['status' => 404, 'error' => 'Postcode not found'], 404),
            'api.postcodes.io/postcodes/BL2*' => Http::response('down', 503),
        ]);
        $this->find('ZZ1 1ZZ')->assertUnprocessable()->assertJsonValidationErrors(['postcode' => "isn't a postcode we can find"]);
        $this->find('BL2 5EE')->assertStatus(503);
    }

    public function test_towns_outside_a_built_up_area_and_in_london(): void
    {
        Http::fake([
            'api.postcodes.io/postcodes/TR19*' => $this->postcodeFound(['bua' => null, 'parish' => 'Sennen', 'admin_district' => 'Cornwall']),
            'api.postcodes.io/postcodes/SW1A*' => $this->postcodeFound(['bua' => 'City of Westminster', 'region' => 'London']),
        ]);

        $this->find('TR19 7AA')->assertJsonPath('data.town', 'Sennen');
        $this->find('SW1A 1AA')->assertJsonPath('data.town', 'London');
    }

    public function test_the_map_can_be_searched_by_place_and_clicked(): void
    {
        $place = fn (string $type, string $county) => [
            'name_1' => 'Bolton', 'local_type' => $type, 'county_unitary' => $county, 'district_borough' => null, 'latitude' => 53.5, 'longitude' => -2.4,
        ];
        Http::fake([
            'api.postcodes.io/places*' => Http::response(['status' => 200, 'result' => [$place('Hamlet', 'Northumberland'), $place('Town', 'Greater Manchester')]]),
            'api.postcodes.io/postcodes?*' => Http::response(['status' => 200, 'result' => [['postcode' => 'BL2 5EE']]]),
            'api.postcodes.io/postcodes/BL2*' => $this->postcodeFound(),
        ]);

        $this->actingAs($this->manager)->getJson('/api/v1/address-lookup/search?q=Bolton')->assertOk()
            ->assertJsonPath('data.0.label', 'Bolton, Greater Manchester');
        $this->actingAs($this->manager)->getJson('/api/v1/address-lookup/search?q=bl2+5ee')->assertOk()
            ->assertJsonPath('data.0.postcode', 'BL2 5EE');
        $this->actingAs($this->manager)->getJson('/api/v1/address-lookup/nearest?latitude=53.587&longitude=-2.39')->assertOk()
            ->assertJsonPath('data.postcode', 'BL2 5EE')->assertJsonPath('data.town', 'Bolton');
    }

    public function test_out_at_sea_there_is_no_postcode(): void
    {
        Http::fake(['api.postcodes.io/*' => Http::response(['status' => 200, 'result' => null])]);

        $this->actingAs($this->manager)->getJson('/api/v1/address-lookup/nearest?latitude=56&longitude=2')->assertOk()->assertJsonPath('data', null);
    }

    public function test_carers_cant_use_the_lookup(): void
    {
        $carer = User::factory()->withRoles('Carer / Domestic')->create(['tenant_id' => $this->manager->tenant_id]);

        $this->actingAs($carer)->getJson('/api/v1/address-lookup/postcode?postcode=BL25EE')->assertForbidden();
    }
}
