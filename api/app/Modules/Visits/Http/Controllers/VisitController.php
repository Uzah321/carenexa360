<?php

namespace App\Modules\Visits\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Identity\Support\RoleAccess;
use App\Modules\Staff\Models\StaffProfile;
use App\Modules\Visits\Http\Requests\StoreVisitRequest;
use App\Modules\Visits\Http\Requests\UpdateVisitRequest;
use App\Modules\Visits\Http\Resources\VisitResource;
use App\Modules\Visits\Models\Visit;
use App\Modules\Visits\Support\VisitAssignmentNotifier;
use App\Support\Scheduling\ScheduleOverlap;
use Carbon\Carbon;
use Carbon\CarbonPeriod;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class VisitController extends Controller
{
    /** What VisitResource needs: client alerts, carer, the other carers on the call, who cancelled. */
    public const RELATIONS = ['serviceUser.currentAllergies', 'carer', 'groupVisits.carer', 'cancelledBy'];

    /**
     * Scheduling roles see every visit. Everyone else (a carer working
     * through My Day) only ever sees, opens and works on their own.
     */
    public static function assertCanWorkOn(User $user, Visit $visit): void
    {
        abort_unless($user->ownsTenant($visit->tenant_id), 403);
        abort_unless($user->hasAnyRole(RoleAccess::SCHEDULING) || $visit->carer_id === $user->id, 403);
    }

    public function index(Request $request)
    {
        $user = $request->user();

        $visits = Visit::with(self::RELATIONS)
            ->when(! $user->hasAnyRole(RoleAccess::SCHEDULING), fn ($q) => $q->where('carer_id', $user->id))
            ->when($request->query('carer_id'), fn ($q, $carerId) => $q->where('carer_id', $carerId))
            ->when($request->query('service_user_id'), fn ($q, $id) => $q->where('service_user_id', $id))
            ->when($request->query('date'), fn ($q, $date) => $q->where('visit_date', $date))
            ->when($request->query('status'), fn ($q, $status) => $q->where('status', $status))
            ->orderBy('visit_date')
            ->orderBy('start_time')
            ->paginate(max(1, min((int) $request->query('per_page', 20), 100)));

        return VisitResource::collection($visits);
    }

    /** The longest stretch the schedule can ask for in one go: its week view. */
    public const SCHEDULE_MAX_DAYS = 14;

    /**
     * Every visit between two dates, unpaginated, for the Schedule. index()
     * pages at 100 at most, and the Schedule draws a whole day (or week) at
     * once: on a busy day anything past the hundredth visit was quietly
     * missing from the roster. The range is capped instead of the row count.
     */
    public function schedule(Request $request)
    {
        abort_unless($request->user()->hasAnyRole(RoleAccess::SCHEDULING), 403);

        $validated = $request->validate([
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);

        $from = Carbon::parse($validated['from']);
        $to = Carbon::parse($validated['to']);

        if ($from->diffInDays($to) >= self::SCHEDULE_MAX_DAYS) {
            throw ValidationException::withMessages([
                'to' => ['The schedule can show at most '.self::SCHEDULE_MAX_DAYS.' days at a time.'],
            ]);
        }

        $visits = Visit::with(self::RELATIONS)
            ->whereBetween('visit_date', [$from->toDateString(), $to->toDateString()])
            ->orderBy('visit_date')
            ->orderBy('start_time')
            ->orderBy('id')
            ->get();

        return VisitResource::collection($visits);
    }

    public function store(StoreVisitRequest $request)
    {
        // Same gate as reassigning/rescheduling an existing visit (see
        // update() below) — creating one is at least as consequential, and
        // was previously left open to any tenant user, carers included.
        abort_unless(
            $request->user()->hasAnyRole(RoleAccess::SCHEDULING),
            403,
            'You do not have permission to create visits.'
        );

        $tenantId = $request->user()->tenant_id;
        $recurrence = $request->validated('recurrence');
        $carersRequired = (int) ($request->validated('carers_required') ?? 1);

        // One carer per slot: slot 1 is carer_id, the rest come from
        // additional_carer_ids in order, and any slot without one is left
        // unassigned for the rota to fill.
        $slotCarers = array_slice(
            array_pad([$request->validated('carer_id'), ...array_values($request->validated('additional_carer_ids') ?? [])], $carersRequired, null),
            0,
            $carersRequired,
        );

        $dates = $recurrence
            ? $this->expandRecurrence($request->validated('visit_date'), $recurrence)
            : [$request->validated('visit_date')];

        if ($dates === []) {
            throw ValidationException::withMessages([
                'recurrence.weekdays' => ['None of the chosen days fall between the start and end dates.'],
            ]);
        }

        if ($request->boolean('prevent_duplicates')) {
            $this->refuseDuplicates($request, $dates);
        }

        foreach (array_filter($slotCarers) as $slotCarerId) {
            foreach ($dates as $date) {
                if (ScheduleOverlap::conflictExists(
                    $tenantId,
                    $slotCarerId,
                    $date,
                    $request->validated('start_time'),
                    $request->validated('end_time'),
                )) {
                    $field = $slotCarerId === $request->validated('carer_id') ? 'carer_id' : 'additional_carer_ids';

                    throw ValidationException::withMessages([
                        $field => ["{$this->carerName($slotCarerId)} already has an overlapping visit or shift on {$date}."],
                    ]);
                }
            }
        }

        $warnings = collect(array_filter($slotCarers))
            ->flatMap(fn ($slotCarerId) => $this->skillWarnings($slotCarerId, $request->validated('required_skills', [])))
            ->unique()
            ->values()
            ->all();

        $visits = DB::transaction(function () use ($request, $tenantId, $dates, $slotCarers, $carersRequired) {
            $attributes = $request->safe()->except(['recurrence', 'visit_date', 'carer_id', 'carers_required', 'additional_carer_ids', 'prevent_duplicates']);

            $created = collect($dates)->flatMap(function ($date) use ($attributes, $tenantId, $slotCarers, $carersRequired) {
                $groupKey = $carersRequired > 1 ? (string) Str::uuid() : null;

                return collect($slotCarers)->map(fn ($slotCarerId, $index) => Visit::create([
                    ...$attributes,
                    'tenant_id' => $tenantId,
                    'carer_id' => $slotCarerId,
                    'visit_date' => $date,
                    'status' => 'scheduled',
                    'group_key' => $groupKey,
                    'carers_required' => $carersRequired,
                    'slot' => $index + 1,
                ]));
            });

            return EloquentCollection::make($created);
        });

        $visits->load(self::RELATIONS);

        // Deferred past the response — there's no queue worker running here,
        // so this is what keeps an outbound SendGrid call (or a slow/failing
        // one) from adding latency to the scheduling action that triggered it.
        dispatch(fn () => VisitAssignmentNotifier::notifyBatch($visits))->afterResponse();

        return response()->json([
            'data' => $visits->count() === 1
                ? (new VisitResource($visits->first()))->resolve($request)
                : $visits->map(fn ($visit) => (new VisitResource($visit))->resolve($request))->all(),
            'warnings' => $warnings,
        ], 201);
    }

    public function show(Request $request, Visit $visit)
    {
        self::assertCanWorkOn($request->user(), $visit);

        return new VisitResource($visit->load(self::RELATIONS));
    }

    public function update(UpdateVisitRequest $request, Visit $visit)
    {
        self::assertCanWorkOn($request->user(), $visit);

        $tenantId = $visit->tenant_id;
        $carerId = $request->validated('carer_id', $visit->carer_id);
        $date = $request->validated('visit_date', $visit->visit_date->toDateString());
        $startTime = $request->validated('start_time', $visit->start_time);
        $endTime = $request->validated('end_time', $visit->end_time);

        $changesSchedule = $request->hasAny(['carer_id', 'visit_date', 'start_time', 'end_time']);

        // Carry a reason: without one the client only has a bare 403 to show, and
        // "Something went wrong" gives a carer no idea why their edit was refused.
        abort_if(
            $changesSchedule && ! $request->user()->hasAnyRole(RoleAccess::SCHEDULING),
            403,
            'You do not have permission to reschedule or reassign visits.'
        );

        // The task checklist is a record of care actually delivered, so it may
        // only be filled in while the visit is running. Checking out completes
        // the visit and freezes it — the UI disables the checkboxes at that
        // point, but the rule has to live here too, or a direct API call could
        // still rewrite a finished visit's care record after the fact.
        if ($request->hasAny(['completed_care_tasks', 'medication_tasks_completed'])
            && $visit->status !== 'in_progress') {
            throw ValidationException::withMessages([
                'status' => ["The task checklist can only be changed while the visit is in progress (this visit is {$visit->status})."],
            ]);
        }

        // Cancelling has to go through the cancel action, which records why and
        // whether the client is still charged — a bare status flip would leave
        // a cancelled visit with no reason and nothing for billing to go on.
        if ($request->validated('status') === 'cancelled' && $visit->status !== 'cancelled') {
            throw ValidationException::withMessages([
                'status' => ['Use "Cancel visit" to cancel, so the reason and charge are recorded.'],
            ]);
        }

        // The other carers' places on the same call (double-ups).
        $siblings = $visit->groupSlots()->reject(fn (Visit $slot) => $slot->id === $visit->id);

        if ($carerId && $siblings->contains('carer_id', $carerId)) {
            throw ValidationException::withMessages([
                'carer_id' => ["{$this->carerName($carerId)} is already on this call."],
            ]);
        }

        if ($changesSchedule && $carerId && ScheduleOverlap::conflictExists(
            $tenantId, $carerId, $date, $startTime, $endTime, ['visit' => $visit->id]
        )) {
            throw ValidationException::withMessages([
                'carer_id' => ["This carer already has an overlapping visit or shift on {$date}."],
            ]);
        }

        // A double-up is one call: moving it moves every carer's place on it.
        // The edit form always sends the date and times, so compare values
        // rather than checking which fields were sent.
        $movesCall = $siblings->isNotEmpty() && (
            $date !== $visit->visit_date->toDateString()
            || substr($startTime, 0, 5) !== substr($visit->start_time, 0, 5)
            || substr($endTime, 0, 5) !== substr($visit->end_time, 0, 5)
        );
        if ($movesCall) {
            foreach ($siblings as $sibling) {
                if ($sibling->carer_id && ScheduleOverlap::conflictExists(
                    $tenantId, $sibling->carer_id, $date, $startTime, $endTime, ['visit' => $sibling->id]
                )) {
                    throw ValidationException::withMessages([
                        'carer_id' => ["{$this->carerName($sibling->carer_id)}, also on this call, already has an overlapping visit or shift on {$date}."],
                    ]);
                }
            }
        }

        $warnings = $this->skillWarnings($carerId, $request->validated('required_skills', $visit->required_skills ?? []));

        $previousCarerId = $visit->carer_id;

        $attributes = $request->validated();

        // Reinstating a cancelled visit clears the cancellation it carried.
        if ($visit->status === 'cancelled' && isset($attributes['status']) && $attributes['status'] !== 'cancelled') {
            $attributes = [...$attributes, ...self::CLEARED_CANCELLATION];
        }

        DB::transaction(function () use ($visit, $attributes, $siblings, $movesCall, $date, $startTime, $endTime) {
            $visit->update($attributes);

            if ($movesCall) {
                $siblings->each(fn (Visit $sibling) => $sibling->update([
                    'visit_date' => $date,
                    'start_time' => $startTime,
                    'end_time' => $endTime,
                ]));
            }
        });

        $fresh = $visit->fresh()->load(self::RELATIONS);

        // Only a genuine new assignment — unassigning, or an edit that leaves
        // the carer untouched, has no one new to tell. Deferred past the
        // response for the same reason as store() above.
        if ($fresh->carer_id && $fresh->carer_id !== $previousCarerId) {
            dispatch(fn () => VisitAssignmentNotifier::notify($fresh))->afterResponse();
        }

        return response()->json([
            'data' => (new VisitResource($fresh))->resolve($request),
            'warnings' => $warnings,
        ]);
    }

    /** The client already has a call at exactly these times on one of the dates. */
    protected function refuseDuplicates(StoreVisitRequest $request, array $dates): void
    {
        $taken = Visit::query()
            ->where('service_user_id', $request->validated('service_user_id'))
            ->whereIn('visit_date', $dates)
            ->where('start_time', $request->validated('start_time'))
            ->where('end_time', $request->validated('end_time'))
            ->where('status', '!=', 'cancelled')
            ->orderBy('visit_date')
            ->pluck('visit_date')
            ->map(fn ($date) => $date->format('j M Y'))
            ->unique();

        if ($taken->isNotEmpty()) {
            $more = $taken->count() > 3 ? ' and '.($taken->count() - 3).' more' : '';

            throw ValidationException::withMessages([
                'start_time' => ["There's already a visit at this time on {$taken->take(3)->implode(', ')}{$more}."],
            ]);
        }
    }

    protected function expandRecurrence(string $startDate, array $recurrence): array
    {
        $weekdays = $recurrence['weekdays'];
        $period = CarbonPeriod::create($startDate, $recurrence['until']);

        return collect($period)
            ->filter(fn ($date) => in_array((int) $date->dayOfWeek, $weekdays, true))
            ->map(fn ($date) => $date->toDateString())
            ->values()
            ->all();
    }

    public const CLEARED_CANCELLATION = [
        'cancellation_reason' => null,
        'cancellation_notes' => null,
        'cancellation_charge_percent' => null,
        'cancelled_at' => null,
        'cancelled_by' => null,
    ];

    protected function carerName(int $userId): string
    {
        return User::withoutGlobalScopes()->whereKey($userId)->value('name') ?? 'This carer';
    }

    protected function skillWarnings(?int $carerId, array $requiredSkills): array
    {
        if (! $carerId || empty($requiredSkills)) {
            return [];
        }

        // Fetch the hydrated model (not ->value()) so the 'skills' jsonb
        // column passes through Eloquent's array cast instead of coming
        // back as a raw JSON string.
        $carerSkills = StaffProfile::withoutTenantScope()
            ->where('user_id', $carerId)
            ->first()?->skills ?? [];

        $missing = array_diff($requiredSkills, $carerSkills);

        if (empty($missing)) {
            return [];
        }

        return ['Assigned carer is missing required skill(s): '.implode(', ', $missing)];
    }
}
