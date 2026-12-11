<?php

namespace App\Modules\Medications\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Medications\Models\DmdProduct;
use Illuminate\Http\Request;

/** The dm+d lookup behind the medication form's name field. */
class MedicineSearchController extends Controller
{
    public function index(Request $request)
    {
        $term = trim((string) $request->validate(['q' => ['nullable', 'string', 'max:100']])['q'] ?? '');
        // Until dm+d has been imported the form says so, and names are typed.
        $available = DmdProduct::query()->exists();

        $results = ($available && mb_strlen($term) >= 2)
            ? DmdProduct::search($term)->limit(20)->get(['dmd_id', 'type', 'name', 'description'])
            : collect();

        return response()->json([
            'available' => $available,
            'data' => $results->map(fn (DmdProduct $p) => [
                'dmd_id' => $p->dmd_id,
                'type' => $p->type,
                'name' => $p->name,
                'description' => $p->description,
            ]),
        ]);
    }
}
