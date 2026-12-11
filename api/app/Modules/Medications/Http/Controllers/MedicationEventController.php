<?php

namespace App\Modules\Medications\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Medications\Models\Medication;
use App\Modules\Medications\Models\MedicationAdministration;
use App\Modules\Organization\Support\TenantSettings;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Support\Time\TenantClock;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;

/**
 * One day of the client's eMAR as a table: every scheduled dose with what
 * was recorded for it (or that nothing was), plus PRN and other doses
 * recorded that day. The medicines themselves are managed elsewhere; this
 * is the day's record.
 */
class MedicationEventController extends Controller
{
    public function index(Request $request, ServiceUser $serviceUser)
    {
        abort_unless($request->user()->ownsTenant($serviceUser->tenant_id), 403);

        $tenantId = $serviceUser->tenant_id;
        $date = $request->validate(['date' => ['nullable', 'date_format:Y-m-d']])['date'] ?? TenantClock::today($tenantId);
        $today = TenantClock::today($tenantId);
        $nowMinutes = $this->minutes(TenantClock::now($tenantId)->format('H:i'));
        $window = (int) TenantSettings::for($tenantId, 'medication_window_minutes');

        $medications = $serviceUser->medications()
            ->with(['administrations' => fn ($q) => $q
                ->whereBetween('administered_at', TenantClock::dayBoundsUtc($tenantId, $date))
                ->with(['administeredBy', 'witness'])
                ->orderBy('administered_at')])
            ->get();

        $events = collect();

        foreach ($medications as $medication) {
            $records = $medication->administrations;
            $matched = collect();

            if ($this->scheduledOn($medication, $date)) {
                foreach ($medication->schedule ?? [] as $time) {
                    $record = $records->first(fn (MedicationAdministration $a) => $a->scheduled_time === $time && ! $matched->contains($a->id));
                    if ($record) {
                        $matched->push($record->id);
                    }

                    $events->push($this->event($medication, $time, $record, true, $this->unrecordedStatus($date, $today, $time, $nowMinutes, $window)));
                }
            }

            // PRN doses, and anything recorded outside the schedule.
            foreach ($records->reject(fn ($a) => $matched->contains($a->id)) as $record) {
                $time = $record->scheduled_time ?: TenantClock::local($tenantId, $record->administered_at)->format('H:i');
                $events->push($this->event($medication, $time, $record, false, null));
            }
        }

        $events = $events->sortBy([['time', 'asc'], ['medication.name', 'asc']])->values();

        return response()->json([
            'date' => $date,
            'events' => $events,
            'summary' => $this->summary($events),
        ]);
    }

    /** Whether the medication was meant to be given on this day at all. */
    private function scheduledOn(Medication $medication, string $date): bool
    {
        if ($medication->is_prn || empty($medication->schedule)) {
            return false;
        }
        if ($medication->start_date && $medication->start_date->toDateString() > $date) {
            return false;
        }
        if ($medication->end_date && $medication->end_date->toDateString() < $date) {
            return false;
        }

        // A stopped medicine is only shown for days before it was stopped.
        $stoppedOn = $medication->archived_at?->toDateString()
            ?? ($medication->status === 'discontinued' ? $medication->updated_at?->toDateString() : null);

        return ! $stoppedOn || $stoppedOn > $date;
    }

    /** What an unrecorded scheduled dose counts as, depending on when we're looking. */
    private function unrecordedStatus(string $date, string $today, string $time, int $nowMinutes, int $window): string
    {
        if ($date < $today) {
            return 'not_recorded';
        }
        if ($date > $today) {
            return 'upcoming';
        }

        $due = $this->minutes($time);
        if ($nowMinutes > $due + $window) {
            return 'overdue';
        }

        return $nowMinutes >= $due - $window ? 'due' : 'upcoming';
    }

    private function event(Medication $medication, string $time, ?MedicationAdministration $record, bool $scheduled, ?string $unrecordedStatus): array
    {
        return [
            'key' => $record ? "a{$record->id}" : "m{$medication->id}-{$time}",
            'time' => substr($time, 0, 5),
            'scheduled' => $scheduled,
            'medication' => [
                'id' => $medication->id,
                'name' => $medication->name,
                'strength' => $medication->strength,
                'dose' => $medication->dose,
                'route' => $medication->route,
                'is_prn' => (bool) $medication->is_prn,
                'is_controlled_drug' => (bool) $medication->is_controlled_drug,
            ],
            'status' => $record?->status ?? $unrecordedStatus,
            'not_given_reason' => $record?->not_given_reason,
            'administration_id' => $record?->id,
            'recorded_at' => $record?->administered_at?->toIso8601String(),
            'recorded_by' => $record?->administeredBy?->name,
            'witness' => $record?->witness?->name,
            'stock_checked' => (bool) $record?->stock_checked,
            'notes' => $record?->notes,
        ];
    }

    private function summary(Collection $events): array
    {
        $given = ['administered', 'prn', 'self_administered'];
        $notGiven = ['not_given', 'refused', 'not_available', 'hospitalized'];

        return [
            'given' => $events->whereIn('status', $given)->count(),
            'not_given' => $events->whereIn('status', $notGiven)->count(),
            'missed' => $events->where('status', 'missed')->count(),
            'outstanding' => $events->whereIn('status', ['due', 'overdue', 'not_recorded'])->count(),
            'upcoming' => $events->where('status', 'upcoming')->count(),
        ];
    }

    private function minutes(string $time): int
    {
        [$h, $m] = array_map('intval', explode(':', $time) + [0, 0]);

        return $h * 60 + $m;
    }
}
