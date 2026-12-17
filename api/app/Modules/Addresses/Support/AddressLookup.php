<?php

namespace App\Modules\Addresses\Support;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Finds UK addresses from a postcode or a point on the map.
 *
 * Two services do this between them:
 *  - postcodes.io (free, no key) knows every postcode: whether it's real,
 *    where it is, and the town and county. It doesn't know house numbers.
 *  - Ideal Postcodes (paid per lookup, set IDEAL_POSTCODES_API_KEY) lists
 *    every address at a postcode, from Royal Mail's address file. That list
 *    is licensed data, so there is no free equivalent to fall back on.
 *
 * Without a key, or if Ideal Postcodes is down or out of credit, a lookup
 * still fills in the town, county, postcode and map position, and the house
 * and street are typed in.
 *
 * Only the postcode or the point is ever sent, never whose address it is.
 */
class AddressLookup
{
    private const POSTCODES_IO = 'https://api.postcodes.io';

    private const IDEAL_POSTCODES = 'https://api.ideal-postcodes.co.uk/v1';

    public const POSTCODE_PATTERN = '/^\s*([a-z]{1,2}\d[a-z\d]?)\s*(\d[a-z]{2})\s*$/i';

    /** "bl25ee" to "BL2 5EE", or null when it isn't shaped like a UK postcode. */
    public static function normalisePostcode(string $postcode): ?string
    {
        return preg_match(self::POSTCODE_PATTERN, $postcode, $match) ? strtoupper("{$match[1]} {$match[2]}") : null;
    }

    /**
     * Everything known about a postcode, or null when there's no such one.
     *
     * @return array{postcode: string, town: ?string, county: ?string, latitude: ?float, longitude: ?float, addresses: list<array<string, mixed>>, has_address_list: bool}|null
     *
     * @throws AddressLookupUnavailable when neither service could answer
     */
    public function postcode(string $postcode): ?array
    {
        $addresses = $this->addressesAt($postcode);
        $area = null;
        $areaFailed = false;

        try {
            $area = $this->area($postcode);
        } catch (AddressLookupUnavailable $e) {
            $areaFailed = true;
        }

        if ($area === null && ! $addresses) {
            if ($areaFailed) {
                throw new AddressLookupUnavailable('Postcode lookup is unavailable.');
            }

            return null;
        }

        $first = $addresses[0] ?? null;

        return [
            'postcode' => $postcode,
            'town' => $first['town'] ?? $area['town'] ?? null,
            'county' => $first['county'] ?? $area['county'] ?? null,
            'latitude' => $area['latitude'] ?? $first['latitude'] ?? null,
            'longitude' => $area['longitude'] ?? $first['longitude'] ?? null,
            'addresses' => $addresses ?? [],
            // False means the house and street have to be typed in.
            'has_address_list' => (bool) $addresses,
        ];
    }

    /**
     * Places matching a search: a postcode, or the name of a town or village.
     *
     * @return list<array{label: string, postcode: ?string, latitude: float, longitude: float}>
     */
    public function search(string $query): array
    {
        if ($postcode = self::normalisePostcode($query)) {
            $area = $this->area($postcode);

            return $area && $area['latitude'] !== null ? [[
                'label' => implode(', ', array_filter([$postcode, $area['town'], $area['county']])),
                'postcode' => $postcode,
                'latitude' => $area['latitude'],
                'longitude' => $area['longitude'],
            ]] : [];
        }

        $places = $this->postcodesIo('/places', ['q' => $query, 'limit' => 25]) ?? [];

        // Bigger places first: "Bolton" should offer the town before a hamlet.
        $rank = fn (array $place) => array_search($place['local_type'], ['City', 'Town', 'Suburban Area', 'Village', 'Hamlet'], true);

        return collect($places)
            ->sortBy(fn (array $place) => $rank($place) === false ? 9 : $rank($place))
            ->take(6)
            ->map(fn (array $place) => [
                'label' => implode(', ', array_unique(array_filter([
                    $place['name_1'], $place['district_borough'] ?? null, $place['county_unitary'] ?? null,
                ]))),
                'postcode' => null,
                'latitude' => (float) $place['latitude'],
                'longitude' => (float) $place['longitude'],
            ])
            ->values()
            ->all();
    }

    /** The postcode nearest a point on the map, or null if there's none within 2 km. */
    public function nearestPostcode(float $latitude, float $longitude): ?string
    {
        $found = $this->postcodesIo('/postcodes', ['lat' => $latitude, 'lon' => $longitude, 'limit' => 1, 'radius' => 2000]);

        return $found[0]['postcode'] ?? null;
    }

    /** @return array{town: ?string, county: ?string, latitude: ?float, longitude: ?float}|null */
    private function area(string $postcode): ?array
    {
        $found = Cache::remember(
            "address-lookup:area:{$postcode}",
            now()->addDays(30),
            // An array either way: a null wouldn't be remembered.
            fn () => ['found' => $this->postcodesIo('/postcodes/'.rawurlencode($postcode))],
        )['found'];

        if (! $found) {
            return null;
        }

        // "Bolton (Bolton)" is the built-up area and its district. Out in
        // the country there's no built-up area, and the parish says more
        // than the district does. London's are its boroughs, which nobody
        // writes as the town.
        $town = ($found['region'] ?? null) === 'London' ? 'London' : trim(preg_replace('/\s*\(.*\)$/', '', (string) ($found['bua'] ?? '')));
        if ($town === '' && ! str_contains((string) ($found['parish'] ?? ''), 'unparished')) {
            $town = trim((string) ($found['parish'] ?? ''));
        }

        return [
            'town' => $town !== '' ? $town : ($found['admin_district'] ?? null),
            'county' => $found['admin_county'] ?? null,
            'latitude' => isset($found['latitude']) ? (float) $found['latitude'] : null,
            'longitude' => isset($found['longitude']) ? (float) $found['longitude'] : null,
        ];
    }

    /**
     * Every address at the postcode, or null when there's no key or the
     * service couldn't answer.
     *
     * @return list<array<string, mixed>>|null
     */
    private function addressesAt(string $postcode): ?array
    {
        $key = config('services.ideal_postcodes.key');
        if (! $key) {
            return null;
        }

        // Kept briefly, so choosing again from the list isn't charged twice.
        $cacheKey = "address-lookup:addresses:{$postcode}";
        if (($cached = Cache::get($cacheKey)) !== null) {
            return $cached;
        }

        try {
            $response = $this->client()
                ->withHeaders(['Authorization' => "api_key=\"{$key}\""])
                ->get(self::IDEAL_POSTCODES.'/postcodes/'.rawurlencode($postcode));
        } catch (ConnectionException $e) {
            Log::warning('Ideal Postcodes could not be reached.', ['error' => $e->getMessage()]);

            return null;
        }

        if ($response->status() === 404) {
            return [];
        }

        if (! $response->successful()) {
            // Out of credit or a bad key is for the office to fix, so it
            // has to be findable in the log.
            Log::warning('Ideal Postcodes refused a lookup.', ['status' => $response->status(), 'code' => $response->json('code'), 'message' => $response->json('message')]);

            return null;
        }

        $addresses = collect($response->json('result', []))->map(fn (array $address) => [
            'label' => implode(', ', array_filter([$address['line_1'], $address['line_2'] ?? '', $address['line_3'] ?? ''])),
            'address_line_1' => $address['line_1'],
            'address_line_2' => implode(', ', array_filter([$address['line_2'] ?? '', $address['line_3'] ?? ''])) ?: null,
            'town' => self::titleCase((string) $address['post_town']),
            'county' => ($address['county'] ?? '') ?: null,
            'postcode' => ($address['postcode'] ?? '') ?: $postcode,
            'latitude' => is_numeric($address['latitude'] ?? null) ? (float) $address['latitude'] : null,
            'longitude' => is_numeric($address['longitude'] ?? null) ? (float) $address['longitude'] : null,
        ])->values()->all();

        Cache::put($cacheKey, $addresses, now()->addHour());

        return $addresses;
    }

    /** Post towns come in capitals: "BOLTON", "STOKE-ON-TRENT". */
    private static function titleCase(string $town): string
    {
        $town = mb_convert_case(mb_strtolower($town), MB_CASE_TITLE, 'UTF-8');

        return preg_replace_callback('/(?<=[\s-])(On|Upon|Under|In|Le|The|By|Of|And)(?=[\s-])/u', fn ($m) => mb_strtolower($m[0]), $town);
    }

    /** A postcodes.io result, or null when it has nothing for the question. */
    private function postcodesIo(string $path, array $query = []): ?array
    {
        try {
            $response = $this->client()->get(self::POSTCODES_IO.$path, $query);
        } catch (Throwable $e) {
            Log::warning('postcodes.io could not be reached.', ['error' => $e->getMessage()]);

            throw new AddressLookupUnavailable('Postcode lookup is unavailable.', previous: $e);
        }

        if (in_array($response->status(), [400, 404], true)) {
            return null;
        }

        if (! $response->successful()) {
            Log::warning('postcodes.io returned an error.', ['status' => $response->status()]);

            throw new AddressLookupUnavailable('Postcode lookup is unavailable.');
        }

        return $response->json('result') ?: null;
    }

    private function client(): PendingRequest
    {
        return Http::acceptJson()->connectTimeout(4)->timeout(8);
    }
}
