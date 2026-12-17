<?php

namespace App\Modules\RiskAssessments\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class RiskAssessmentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'service_user_id' => $this->service_user_id,
            'risk_name' => $this->risk_name,
            'risk_triggers' => $this->risk_triggers,
            'risk_management' => $this->risk_management,
            // Only when one assessment is opened; the list leaves it out.
            'report' => $this->whenLoaded('currentVersion', fn () => $this->currentVersion?->report),
            'version' => $this->version,
            'created_by' => $this->created_by,
            'created_by_name' => $this->whenLoaded('createdBy', fn () => $this->createdBy?->name),
            'updated_by_name' => $this->whenLoaded('updatedBy', fn () => $this->updatedBy?->name),
            'archived_at' => $this->archived_at,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
