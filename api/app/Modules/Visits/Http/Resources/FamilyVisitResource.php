<?php

namespace App\Modules\Visits\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * A visit as a relative sees it: when it was planned, when the carer
 * actually arrived and left, who came, and what got done. Leaves out what
 * the full VisitResource carries for staff: the office's notes to the
 * carer, GPS fixes, check-in overrides, and cancellation notes and charges.
 *
 * A double-up call arrives here as one row (FamilyPortalController keeps
 * one slot per call), so carer_names lists everyone on it.
 */
class FamilyVisitResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $slots = $this->groupSlots();

        return [
            'id' => $this->id,
            'visit_date' => $this->visit_date?->toDateString(),
            'start_time' => $this->start_time ? substr($this->start_time, 0, 5) : null,
            'end_time' => $this->end_time ? substr($this->end_time, 0, 5) : null,
            'status' => $this->status,
            'carer_names' => $slots
                ->map(fn ($slot) => $slot->relationLoaded('carer') ? $slot->carer?->name : null)
                ->filter()
                ->values()
                ->all(),
            'carers_required' => $this->carers_required ?? 1,
            'arrived_at' => $this->check_in_at,
            'left_at' => $this->check_out_at,
            'care_tasks' => $this->care_tasks ?? [],
            'completed_care_tasks' => $this->completed_care_tasks ?? [],
            'medication_tasks' => (bool) $this->medication_tasks,
            'medication_tasks_completed' => (bool) $this->medication_tasks_completed,
            'cancellation_reason' => $this->cancellation_reason,
        ];
    }
}
