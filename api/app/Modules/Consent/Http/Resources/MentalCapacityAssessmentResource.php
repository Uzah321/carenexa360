<?php

namespace App\Modules\Consent\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class MentalCapacityAssessmentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'service_user_id' => $this->service_user_id,
            'decision' => $this->decision,
            'assessed_on' => $this->assessed_on?->toDateString(),
            'assessor_name' => $this->assessor_name,
            'impairment' => $this->impairment,
            'impairment_details' => $this->impairment_details,
            'understands' => $this->understands,
            'retains' => $this->retains,
            'weighs' => $this->weighs,
            'communicates' => $this->communicates,
            'support_given' => $this->support_given,
            'outcome' => $this->outcome,
            'best_interests_decision' => $this->best_interests_decision,
            'people_consulted' => $this->people_consulted,
            'review_date' => $this->review_date?->toDateString(),
            'notes' => $this->notes,
            'recorded_by' => $this->recorded_by,
            'recorded_by_name' => $this->whenLoaded('recorder', fn () => $this->recorder?->name),
            'created_at' => $this->created_at,
        ];
    }
}
