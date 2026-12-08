<?php

namespace App\Modules\ServiceUsers\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * What a relative sees about the person they care about: who they are and
 * how they like to be looked after. Leaves out the clinical and internal
 * fields the full ServiceUserResource carries for staff (NHS and hospital
 * numbers, funding, behavioural and capacity notes, map coordinates, the
 * discharge summary).
 */
class FamilyServiceUserResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'first_name' => $this->first_name,
            'last_name' => $this->last_name,
            'preferred_name' => $this->preferred_name,
            'date_of_birth' => $this->date_of_birth?->toDateString(),
            'address' => $this->address,
            'language' => $this->language,
            'status' => $this->status,
            'resuscitation_status' => $this->resuscitation_status,
            'no_known_allergies' => (bool) $this->no_known_allergies,
            'communication_needs' => $this->communication_needs,
            'dietary_needs' => $this->dietary_needs,
            'mobility_notes' => $this->mobility_notes,
            'preferred_routines' => $this->preferred_routines,
            'cultural_preferences' => $this->cultural_preferences,
            'religious_requirements' => $this->religious_requirements,
        ];
    }
}
