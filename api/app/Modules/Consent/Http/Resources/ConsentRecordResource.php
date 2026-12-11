<?php

namespace App\Modules\Consent\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ConsentRecordResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'service_user_id' => $this->service_user_id,
            'consent_type' => $this->consent_type,
            'description' => $this->description,
            'decision' => $this->decision,
            'given_by' => $this->given_by,
            'given_by_name' => $this->given_by_name,
            'decision_date' => $this->decision_date?->toDateString(),
            'review_date' => $this->review_date?->toDateString(),
            'notes' => $this->notes,
            'recorded_by' => $this->recorded_by,
            'recorded_by_name' => $this->whenLoaded('recorder', fn () => $this->recorder?->name),
            'created_at' => $this->created_at,
        ];
    }
}
