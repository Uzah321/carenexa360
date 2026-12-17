<?php

namespace App\Modules\Addresses\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Addresses\Support\AddressLookup;
use App\Modules\Addresses\Support\AddressLookupUnavailable;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** Behind the address form's "Find address" and "Find location on map". */
class AddressLookupController extends Controller
{
    public function __construct(private readonly AddressLookup $lookup) {}

    public function postcode(Request $request)
    {
        $validated = $request->validate(['postcode' => ['required', 'string', 'max:12']]);
        $postcode = AddressLookup::normalisePostcode($validated['postcode'])
            ?? throw ValidationException::withMessages(['postcode' => 'Enter a full UK postcode, such as BL2 5EE.']);

        return $this->answer(fn () => $this->lookup->postcode($postcode)
            ?? throw ValidationException::withMessages(['postcode' => "{$postcode} isn't a postcode we can find. Check it, or type the address in."]));
    }

    public function search(Request $request)
    {
        $validated = $request->validate(['q' => ['required', 'string', 'min:2', 'max:100']]);

        return $this->answer(fn () => $this->lookup->search($validated['q']));
    }

    /** What's at a point on the map: the nearest postcode and its addresses. */
    public function nearest(Request $request)
    {
        $validated = $request->validate([
            'latitude' => ['required', 'numeric', 'between:-90,90'],
            'longitude' => ['required', 'numeric', 'between:-180,180'],
        ]);

        return $this->answer(function () use ($validated) {
            $postcode = $this->lookup->nearestPostcode((float) $validated['latitude'], (float) $validated['longitude']);

            return $postcode ? $this->lookup->postcode($postcode) : null;
        });
    }

    private function answer(Closure $find): JsonResponse
    {
        try {
            return response()->json(['data' => $find()]);
        } catch (AddressLookupUnavailable) {
            return response()->json(['message' => 'Address lookup isn\'t available right now. You can still type the address in.'], 503);
        }
    }
}
