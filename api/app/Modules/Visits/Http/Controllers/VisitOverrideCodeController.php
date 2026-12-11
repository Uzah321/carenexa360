<?php

namespace App\Modules\Visits\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Identity\Support\RoleAccess;
use App\Modules\Visits\Models\Visit;
use App\Modules\Visits\Models\VisitOverrideCode;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/**
 * The office side of a check-in override: a carer at the client's home who
 * can't check in or out (no signal, GPS placing them down the road) calls
 * in, and someone with a scheduling role issues a code for that one visit.
 */
class VisitOverrideCodeController extends Controller
{
    public function store(Request $request, Visit $visit)
    {
        $user = $request->user();
        abort_unless($user->ownsTenant($visit->tenant_id), 403);
        abort_unless($user->hasAnyRole(RoleAccess::SCHEDULING), 403);
        // Nobody signs off their own exception.
        abort_if($visit->carer_id === $user->id, 403, "You can't issue an override code for your own visit.");
        abort_if(in_array($visit->status, ['completed', 'cancelled', 'missed'], true), 422, 'This visit is already closed.');

        $validated = $request->validate([
            'reason' => ['required', 'string', 'max:500'],
        ]);

        $code = VisitOverrideCode::generate();

        $override = DB::transaction(function () use ($visit, $user, $validated, $code) {
            // One live code per visit: a new one replaces any still open.
            VisitOverrideCode::where('visit_id', $visit->id)->usable()->update(['revoked_at' => now()]);

            return VisitOverrideCode::create([
                'tenant_id' => $visit->tenant_id,
                'visit_id' => $visit->id,
                'code_hash' => Hash::make($code),
                'reason' => $validated['reason'],
                'issued_by' => $user->id,
                'expires_at' => now()->addMinutes(VisitOverrideCode::VALID_FOR_MINUTES),
            ]);
        });

        // The code itself is only ever shown here, once.
        return response()->json(['data' => [
            'code' => $code,
            'expires_at' => $override->expires_at->toIso8601String(),
            'reason' => $override->reason,
        ]], 201);
    }
}
