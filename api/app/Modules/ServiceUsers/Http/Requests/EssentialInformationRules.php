<?php

namespace App\Modules\ServiceUsers\Http\Requests;

use App\Modules\Visits\Support\CheckInZone;

/** The "My Essential Information" fields, the same when adding a client as when editing one. */
trait EssentialInformationRules
{
    protected function essentialInformationRules(): array
    {
        return [
            // The client's own check-in zone; null uses the organisation's.
            'geofence_radius_meters' => ['nullable', 'integer', 'between:'.CheckInZone::MIN_RADIUS_METERS.','.CheckInZone::MAX_RADIUS_METERS],
            'pronouns' => ['nullable', 'string', 'max:50'],
            'ethnicity' => ['nullable', 'string', 'max:100'],
            'interpreter_needs' => ['nullable', 'string', 'max:255'],
            'religious_background' => ['nullable', 'string', 'max:255'],
            'living_arrangements' => ['nullable', 'string'],
            'sensory_cognition_needs' => ['nullable', 'string'],
            'personal_care_needs' => ['nullable', 'string'],
            'medication_storage' => ['nullable', 'string'],
            'medication_how_taken' => ['nullable', 'string'],
            'medication_support' => ['nullable', 'string'],
            'medication_frequency' => ['nullable', 'string'],
            'carer_preferences' => ['nullable', 'string'],
            'visit_pattern' => ['nullable', 'string'],
            'carers_per_visit' => ['nullable', 'integer', 'min:1', 'max:6'],
            'carers_per_visit_notes' => ['nullable', 'string'],
            'immediate_risks' => ['sometimes', 'array', 'max:50'],
            'immediate_risks.*' => ['string', 'max:100', 'distinct'],
        ];
    }
}
