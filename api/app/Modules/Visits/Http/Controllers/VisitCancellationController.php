<?php

namespace App\Modules\Visits\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Organization\Support\TenantSettings;
use App\Modules\Visits\Http\Requests\CancelVisitRequest;
use App\Modules\Visits\Http\Resources\VisitResource;
use App\Modules\Visits\Models\Visit;
use App\Modules\Visits\Support\SchedulingRoles;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class VisitCancellationController extends Controller
{
    /**
     * Cancel a visit with a reason, optional notes, and whether the client is
     * still charged. A double-up call is cancelled as a whole — every carer's
     * place on it — since it's the client's call that isn't happening.
     */
    public function store(CancelVisitRequest $request, Visit $visit)
    {
        abort_unless(
            $request->user()->hasAnyRole(SchedulingRoles::ALLOWED),
            403,
            'You do not have permission to cancel visits.'
        );

        if (! in_array($visit->status, Visit::CANCELLABLE_STATUSES, true)) {
            throw ValidationException::withMessages([
                'status' => ["This visit is {$visit->status} and can no longer be cancelled."],
            ]);
        }

        $chargePercent = $request->boolean('charge')
            ? (int) TenantSettings::for($visit->tenant_id, 'cancellation_charge_percent')
            : 0;

        DB::transaction(function () use ($request, $visit, $chargePercent) {
            $visit->groupSlots()
                ->filter(fn (Visit $slot) => in_array($slot->status, Visit::CANCELLABLE_STATUSES, true))
                ->each(fn (Visit $slot) => $slot->update([
                    'status' => 'cancelled',
                    'cancellation_reason' => $request->validated('reason'),
                    'cancellation_notes' => $request->validated('notes'),
                    'cancellation_charge_percent' => $chargePercent,
                    'cancelled_at' => now(),
                    'cancelled_by' => $request->user()->id,
                ]));
        });

        return new VisitResource($visit->fresh()->load(VisitController::RELATIONS));
    }
}
