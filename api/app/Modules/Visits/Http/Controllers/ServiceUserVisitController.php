<?php

namespace App\Modules\Visits\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\Visits\Http\Resources\VisitResource;
use App\Modules\Visits\Models\Visit;
use App\Support\Time\TenantClock;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * One client's visits, for the calendar on their profile.
 *
 * These are the same rows the Schedule, Visits and My Day read, not a copy:
 * that is what keeps the two calendars in step. Booking, moving and
 * cancelling go through VisitController and VisitCancellationController, the
 * same as from the Schedule.
 *
 * A call with two or more carers is stored as one row per carer. Here it's
 * one entry, its first place, with the others listed in `co_carers`.
 */
class ServiceUserVisitController extends Controller
{
    /** A month view shows up to six whole weeks. */
    public const CALENDAR_MAX_DAYS = 62;

    /** Every visit between two dates, for the calendar. */
    public function calendar(Request $request, ServiceUser $serviceUser)
    {
        abort_unless($request->user()->ownsTenant($serviceUser->tenant_id), 403);

        $validated = $request->validate([
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);

        if (Carbon::parse($validated['from'])->diffInDays(Carbon::parse($validated['to'])) >= self::CALENDAR_MAX_DAYS) {
            throw ValidationException::withMessages([
                'to' => ['The calendar can show at most '.self::CALENDAR_MAX_DAYS.' days at a time.'],
            ]);
        }

        return VisitResource::collection(
            $this->calls($serviceUser)
                ->whereBetween('visit_date', [$validated['from'], $validated['to']])
                ->orderBy('visit_date')
                ->orderBy('start_time')
                ->orderBy('id')
                ->get()
        );
    }

    /**
     * The client's visits as a list: `upcoming` (still to happen, soonest
     * first) or `history` (everything else, most recent first). A past
     * visit nobody checked in to is history too, so it can't go unnoticed
     * as if it were still to come.
     */
    public function index(Request $request, ServiceUser $serviceUser)
    {
        abort_unless($request->user()->ownsTenant($serviceUser->tenant_id), 403);

        $validated = $request->validate([
            'view' => ['required', Rule::in(['upcoming', 'history'])],
            'status' => ['nullable', Rule::in(Visit::STATUSES)],
            'per_page' => ['nullable', 'integer', 'between:1,100'],
        ]);

        $today = TenantClock::today($serviceUser->tenant_id);
        $open = ['scheduled', 'in_progress'];
        $direction = $validated['view'] === 'upcoming' ? 'asc' : 'desc';

        return VisitResource::collection(
            $this->calls($serviceUser)
                ->when(
                    $validated['view'] === 'upcoming',
                    fn (Builder $query) => $query->whereIn('status', $open)->where('visit_date', '>=', $today),
                    fn (Builder $query) => $query->where(fn (Builder $past) => $past
                        ->whereNotIn('status', $open)
                        ->orWhere('visit_date', '<', $today)),
                )
                ->when($validated['status'] ?? null, fn (Builder $query, string $status) => $query->where('status', $status))
                ->orderBy('visit_date', $direction)
                ->orderBy('start_time', $direction)
                ->orderBy('id', $direction)
                ->paginate((int) ($validated['per_page'] ?? 20))
                ->withQueryString()
        );
    }

    private function calls(ServiceUser $serviceUser): Builder
    {
        return Visit::query()
            ->with(VisitController::RELATIONS)
            ->where('service_user_id', $serviceUser->id)
            ->where('slot', 1);
    }
}
