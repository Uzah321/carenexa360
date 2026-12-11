<?php

namespace App\Modules\Visits\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Identity\Support\RoleAccess;
use App\Modules\Tracking\Models\DutyPeriod;
use App\Modules\Visits\Http\Requests\CheckInRequest;
use App\Modules\Visits\Http\Resources\VisitResource;
use App\Modules\Visits\Models\Visit;
use App\Modules\Visits\Models\VisitOverrideCode;
use App\Modules\Visits\Support\CheckInZone;
use App\Support\Geo\Haversine;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class VisitCheckInController extends Controller
{
    public function checkIn(CheckInRequest $request, Visit $visit)
    {
        VisitController::assertCanWorkOn($request->user(), $visit);
        $this->assertOnDuty($request);
        $override = $this->verifyLocation($request, $visit, 'in');

        $visit->update([
            'check_in_lat' => $request->validated('latitude'),
            'check_in_lng' => $request->validated('longitude'),
            'check_in_accuracy' => $request->validated('accuracy'),
            'check_in_at' => now(),
            'status' => 'in_progress',
            'override_reason' => $override['reason'] ?? null,
            'overridden_by' => $override['by'] ?? null,
        ]);

        return new VisitResource($visit->fresh()->load(['serviceUser', 'carer']));
    }

    public function checkOut(CheckInRequest $request, Visit $visit)
    {
        VisitController::assertCanWorkOn($request->user(), $visit);
        $override = $this->verifyLocation($request, $visit, 'out');

        $visit->update([
            'check_out_lat' => $request->validated('latitude'),
            'check_out_lng' => $request->validated('longitude'),
            'check_out_accuracy' => $request->validated('accuracy'),
            'check_out_at' => now(),
            'status' => 'completed',
            'check_out_override_reason' => $override['reason'] ?? null,
            'check_out_overridden_by' => $override['by'] ?? null,
        ]);

        return new VisitResource($visit->fresh()->load(['serviceUser', 'carer']));
    }

    /**
     * Starting a visit requires being checked in for work.
     *
     * Checking in for the day is what puts a carer on the Live Map and opens
     * their shift record, so a visit that begins before it leaves the shift
     * unaccounted for. Scheduling roles are exempt: when a coordinator starts a
     * visit it is an administrative action on someone else's behalf, not them
     * going out on the round.
     *
     * Note this guards check-IN only. Check-out stays open regardless, or a
     * shift that ended mid-visit would strand the visit in progress forever.
     */
    protected function assertOnDuty(CheckInRequest $request): void
    {
        $user = $request->user();

        if ($user->hasAnyRole(RoleAccess::SCHEDULING) || DutyPeriod::isOnDuty($user->id)) {
            return;
        }

        throw ValidationException::withMessages([
            'duty_period' => ['Check in for work on My Day before starting a visit.'],
        ]);
    }

    /**
     * Carers check in and out only inside the client's check-in zone. Outside
     * it — or with no location at all — a carer needs an override code from
     * the office. Office staff recording a check-in or out on a carer's behalf
     * give a reason instead. Returns the override to record, or null when the
     * carer was inside the zone (or the client has no pin to check against).
     *
     * @return array{reason: string, by: int|null}|null
     */
    protected function verifyLocation(CheckInRequest $request, Visit $visit, string $end): ?array
    {
        $serviceUser = $visit->serviceUser()->withoutTenantScope()->first();

        if (! $serviceUser?->latitude || ! $serviceUser?->longitude) {
            // No pin for this client — nothing to verify against.
            return null;
        }

        $radius = CheckInZone::radiusFor($serviceUser);
        $latitude = $request->validated('latitude');
        $distance = $latitude !== null
            ? Haversine::distanceInMeters(
                (float) $serviceUser->latitude,
                (float) $serviceUser->longitude,
                (float) $latitude,
                (float) $request->validated('longitude'),
            )
            : null;

        if ($distance !== null && $distance <= $radius) {
            return null;
        }

        $user = $request->user();

        // Someone other than the visit's carer — the office, acting for them.
        if ($visit->carer_id !== $user->id) {
            $reason = trim((string) $request->validated('override_reason'));
            if ($reason === '') {
                throw ValidationException::withMessages([
                    'override_reason' => ["Give a reason for recording this check-{$end} away from the client's home."],
                ]);
            }

            return ['reason' => "Recorded by {$user->name} on the carer's behalf: {$reason}", 'by' => $user->id];
        }

        $code = (string) $request->validated('override_code');
        if ($code === '') {
            throw ValidationException::withMessages([
                'latitude' => [$distance === null
                    ? "We couldn't get your location. If you're at the client's home, call the office for an override code."
                    : sprintf(
                        "You're %dm from the client's home and need to be within %dm to check %s. If you're there, call the office for an override code.",
                        round($distance),
                        $radius,
                        $end,
                    )],
            ]);
        }

        return $this->redeemCode($visit, $code, $end);
    }

    /** @return array{reason: string, by: int|null} */
    protected function redeemCode(Visit $visit, string $code, string $end): array
    {
        $usedColumn = $end === 'in' ? 'check_in_used_at' : 'check_out_used_at';

        // The wrong-guess count has to survive the refusal, so the
        // transaction returns null rather than throwing (which would roll the
        // count back with it).
        $override = DB::transaction(function () use ($visit, $code, $usedColumn) {
            $candidates = VisitOverrideCode::with('issuer')
                ->where('visit_id', $visit->id)
                ->usable()
                ->whereNull($usedColumn)
                ->lockForUpdate()
                ->get();

            $match = $candidates->first(fn (VisitOverrideCode $candidate) => $candidate->matches($code));

            if (! $match) {
                if ($candidates->isNotEmpty()) {
                    VisitOverrideCode::whereKey($candidates->modelKeys())->increment('failed_attempts');
                }

                return null;
            }

            $match->update([$usedColumn => now()]);

            return [
                'reason' => sprintf('Override code from %s: %s', $match->issuer?->name ?? 'the office', $match->reason),
                'by' => $match->issued_by,
            ];
        });

        if ($override === null) {
            throw ValidationException::withMessages([
                'override_code' => ["That override code isn't valid for this visit, has expired, or was already used to check {$end}. Call the office for a new one."],
            ]);
        }

        return $override;
    }
}
