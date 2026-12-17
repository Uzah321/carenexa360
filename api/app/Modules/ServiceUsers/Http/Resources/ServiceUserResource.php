<?php

namespace App\Modules\ServiceUsers\Http\Resources;

use App\Modules\Documents\Http\Resources\DocumentResource;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ServiceUserResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'tenant_id' => $this->tenant_id,
            'branch_id' => $this->branch_id,
            'care_manager_id' => $this->care_manager_id,
            'first_name' => $this->first_name,
            'last_name' => $this->last_name,
            'preferred_name' => $this->preferred_name,
            'date_of_birth' => $this->date_of_birth?->toDateString(),
            'nhs_number' => $this->nhs_number,
            'gender' => $this->gender,
            'language' => $this->language,
            'phone' => $this->phone,
            'email' => $this->email,
            // The whole address on one line; the parts below build it.
            'address' => $this->address,
            'address_line_1' => $this->address_line_1,
            'address_line_2' => $this->address_line_2,
            'town' => $this->town,
            'county' => $this->county,
            'postcode' => $this->postcode,
            // Eloquent's decimal:7 cast returns a string (to preserve
            // precision) — cast to float here so the frontend gets real
            // numbers to hand straight to Leaflet/Haversine math.
            'latitude' => $this->latitude !== null ? (float) $this->latitude : null,
            'longitude' => $this->longitude !== null ? (float) $this->longitude : null,
            'geofence_radius_meters' => $this->geofence_radius_meters,
            'funding_source' => $this->funding_source,
            'status' => $this->status,
            'allergies' => $this->allergies ?? [],
            'diagnoses' => $this->diagnoses ?? [],
            'medical_conditions' => $this->medical_conditions ?? [],
            'disabilities' => $this->disabilities ?? [],
            'no_known_allergies' => (bool) $this->no_known_allergies,
            'smoking_status' => $this->smoking_status,
            'alcohol_intake' => $this->alcohol_intake,
            'resuscitation_status' => $this->resuscitation_status,
            'resuscitation_notes' => $this->resuscitation_notes,
            'resuscitation_recorded_at' => $this->resuscitation_recorded_at,
            'resuscitation_recorded_by_name' => $this->whenLoaded('resuscitationRecorder', fn () => $this->resuscitationRecorder?->name),
            'dnacpr_document_id' => $this->dnacpr_document_id,
            'dnacpr_document' => $this->whenLoaded('dnacprDocument', fn () => $this->dnacprDocument ? new DocumentResource($this->dnacprDocument) : null),
            'medical_history_summary' => $this->medical_history_summary,
            'medical_history_reviewed_at' => $this->medical_history_reviewed_at,
            'medical_history_reviewed_by' => $this->medical_history_reviewed_by,
            'medical_history_reviewed_by_name' => $this->whenLoaded('medicalHistoryReviewer', fn () => $this->medicalHistoryReviewer?->name),
            'mobility_notes' => $this->mobility_notes,
            'communication_needs' => $this->communication_needs,
            'dietary_needs' => $this->dietary_needs,
            'cultural_preferences' => $this->cultural_preferences,
            'religious_requirements' => $this->religious_requirements,
            'behavioural_considerations' => $this->behavioural_considerations,
            'preferred_routines' => $this->preferred_routines,
            'capacity_consent_notes' => $this->capacity_consent_notes,
            'referring_hospital' => $this->referring_hospital,
            'hospital_record_number' => $this->hospital_record_number,
            'discharge_date' => $this->discharge_date?->toDateString(),
            'discharge_summary' => $this->discharge_summary,
            // Served by ServiceUserPhotoController; the version changes the
            // URL whenever the photo does, so browsers don't show a stale one.
            'photo_url' => $this->photo_path
                ? "/api/v1/service-users/{$this->id}/photo?v=".($this->updated_at?->getTimestamp() ?? 0)
                : null,
            'pronouns' => $this->pronouns,
            'ethnicity' => $this->ethnicity,
            'interpreter_needs' => $this->interpreter_needs,
            'religious_background' => $this->religious_background,
            'living_arrangements' => $this->living_arrangements,
            'sensory_cognition_needs' => $this->sensory_cognition_needs,
            'personal_care_needs' => $this->personal_care_needs,
            'medication_storage' => $this->medication_storage,
            'medication_how_taken' => $this->medication_how_taken,
            'medication_support' => $this->medication_support,
            'medication_frequency' => $this->medication_frequency,
            'carer_preferences' => $this->carer_preferences,
            'visit_pattern' => $this->visit_pattern,
            'carers_per_visit' => $this->carers_per_visit,
            'carers_per_visit_notes' => $this->carers_per_visit_notes,
            'immediate_risks' => $this->immediate_risks ?? [],
            'carers' => $this->whenLoaded('carers', fn () => $this->carers->map(fn ($carer) => [
                'id' => $carer->id,
                'name' => $carer->name,
            ])),
            'created_at' => $this->created_at,
        ];
    }
}
