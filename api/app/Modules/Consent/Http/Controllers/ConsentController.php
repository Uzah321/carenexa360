<?php

namespace App\Modules\Consent\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Consent\Http\Resources\ConsentRecordResource;
use App\Modules\Consent\Http\Resources\MentalCapacityAssessmentResource;
use App\Modules\Consent\Models\ConsentRecord;
use App\Modules\Consent\Models\MentalCapacityAssessment;
use App\Modules\Identity\Support\RoleAccess;
use App\Modules\ServiceUsers\Models\ServiceUser;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * The client's Consent & Mental Capacity Act records. Anyone who can work
 * on client records can add and correct them; removing one is for care
 * leads, since these are what an inspector asks to see.
 */
class ConsentController extends Controller
{
    // ---- Consent records ----------------------------------------------------

    public function consentIndex(Request $request, ServiceUser $serviceUser)
    {
        abort_unless($request->user()->ownsTenant($serviceUser->tenant_id), 403);

        return ConsentRecordResource::collection(
            ConsentRecord::with('recorder')
                ->where('service_user_id', $serviceUser->id)
                ->orderByDesc('decision_date')
                ->orderByDesc('id')
                ->get()
        );
    }

    public function consentStore(Request $request, ServiceUser $serviceUser)
    {
        abort_unless($request->user()->ownsTenant($serviceUser->tenant_id), 403);

        $record = ConsentRecord::create([
            ...$this->validateConsent($request),
            'tenant_id' => $serviceUser->tenant_id,
            'service_user_id' => $serviceUser->id,
            'recorded_by' => $request->user()->id,
        ]);

        return (new ConsentRecordResource($record->load('recorder')))->response()->setStatusCode(201);
    }

    public function consentUpdate(Request $request, ConsentRecord $consentRecord)
    {
        abort_unless($request->user()->ownsTenant($consentRecord->tenant_id), 403);

        $consentRecord->update($this->validateConsent($request));

        return new ConsentRecordResource($consentRecord->fresh()->load('recorder'));
    }

    public function consentDestroy(Request $request, ConsentRecord $consentRecord)
    {
        $this->authorizeRemoval($request, $consentRecord->tenant_id);
        $consentRecord->delete();

        return response()->noContent();
    }

    private function validateConsent(Request $request): array
    {
        return $request->validate([
            'consent_type' => ['required', 'string', Rule::in(ConsentRecord::TYPES)],
            'description' => ['nullable', 'string', 'max:5000'],
            'decision' => ['required', 'string', Rule::in(ConsentRecord::DECISIONS)],
            'given_by' => ['required', 'string', Rule::in(ConsentRecord::GIVEN_BY)],
            // Anyone but the client themselves is named.
            'given_by_name' => ['nullable', 'required_unless:given_by,client', 'string', 'max:255'],
            'decision_date' => ['required', 'date'],
            'review_date' => ['nullable', 'date', 'after_or_equal:decision_date'],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);
    }

    // ---- MCA assessments ----------------------------------------------------

    public function mcaIndex(Request $request, ServiceUser $serviceUser)
    {
        abort_unless($request->user()->ownsTenant($serviceUser->tenant_id), 403);

        return MentalCapacityAssessmentResource::collection(
            MentalCapacityAssessment::with('recorder')
                ->where('service_user_id', $serviceUser->id)
                ->orderByDesc('assessed_on')
                ->orderByDesc('id')
                ->get()
        );
    }

    public function mcaStore(Request $request, ServiceUser $serviceUser)
    {
        abort_unless($request->user()->ownsTenant($serviceUser->tenant_id), 403);

        $assessment = MentalCapacityAssessment::create([
            ...$this->validateAssessment($request),
            'tenant_id' => $serviceUser->tenant_id,
            'service_user_id' => $serviceUser->id,
            'recorded_by' => $request->user()->id,
        ]);

        return (new MentalCapacityAssessmentResource($assessment->load('recorder')))->response()->setStatusCode(201);
    }

    public function mcaUpdate(Request $request, MentalCapacityAssessment $mcaAssessment)
    {
        abort_unless($request->user()->ownsTenant($mcaAssessment->tenant_id), 403);

        $mcaAssessment->update($this->validateAssessment($request));

        return new MentalCapacityAssessmentResource($mcaAssessment->fresh()->load('recorder'));
    }

    public function mcaDestroy(Request $request, MentalCapacityAssessment $mcaAssessment)
    {
        $this->authorizeRemoval($request, $mcaAssessment->tenant_id);
        $mcaAssessment->delete();

        return response()->noContent();
    }

    private function validateAssessment(Request $request): array
    {
        $validated = $request->validate([
            'decision' => ['required', 'string', 'max:2000'],
            'assessed_on' => ['required', 'date', 'before_or_equal:today'],
            'assessor_name' => ['required', 'string', 'max:255'],
            'impairment' => ['required', 'boolean'],
            'impairment_details' => ['nullable', 'string', 'max:5000'],
            // With an impairment, every stage 2 question must be answered.
            'understands' => ['nullable', 'required_if:impairment,true,1', 'boolean'],
            'retains' => ['nullable', 'required_if:impairment,true,1', 'boolean'],
            'weighs' => ['nullable', 'required_if:impairment,true,1', 'boolean'],
            'communicates' => ['nullable', 'required_if:impairment,true,1', 'boolean'],
            'support_given' => ['nullable', 'string', 'max:5000'],
            'best_interests_decision' => ['nullable', 'string', 'max:5000'],
            'people_consulted' => ['nullable', 'string', 'max:5000'],
            'review_date' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);

        $answers = [
            'impairment' => (bool) $validated['impairment'],
            ...collect(MentalCapacityAssessment::FUNCTIONAL_TEST)->mapWithKeys(
                fn ($ability) => [$ability => isset($validated[$ability]) ? (bool) $validated[$ability] : null]
            )->all(),
        ];

        // Without an impairment the stage 2 answers don't apply.
        if (! $answers['impairment']) {
            foreach (MentalCapacityAssessment::FUNCTIONAL_TEST as $ability) {
                $validated[$ability] = null;
            }
        }

        $validated['outcome'] = MentalCapacityAssessment::outcomeFor($answers);

        if ($validated['outcome'] === 'lacks_capacity' && blank($validated['best_interests_decision'] ?? null)) {
            throw ValidationException::withMessages([
                'best_interests_decision' => ['The client lacks capacity for this decision: record the best-interests decision made for them.'],
            ]);
        }

        return $validated;
    }

    private function authorizeRemoval(Request $request, int $tenantId): void
    {
        abort_unless($request->user()->ownsTenant($tenantId), 403);
        abort_unless($request->user()->hasAnyRole(RoleAccess::CARE_LEADS), 403);
    }
}
