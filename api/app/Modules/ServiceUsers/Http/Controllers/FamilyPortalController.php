<?php

namespace App\Modules\ServiceUsers\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\CarePlanning\Models\CarePlan;
use App\Modules\Documents\Http\Resources\DocumentResource;
use App\Modules\Documents\Models\Document;
use App\Modules\Incidents\Http\Resources\FamilyIncidentResource;
use App\Modules\Incidents\Models\Incident;
use App\Modules\Medications\Models\Medication;
use App\Modules\Medications\Models\MedicationAdministration;
use App\Modules\Observations\Models\Observation;
use App\Modules\Organization\Support\TenantSettings;
use App\Modules\Quality\Models\Complaint;
use App\Modules\ServiceUsers\Http\Requests\StoreFamilyConcernRequest;
use App\Modules\ServiceUsers\Http\Resources\FamilyServiceUserResource;
use App\Modules\ServiceUsers\Http\Resources\ServiceUserResource;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\ServiceUsers\Models\ServiceUserContact;
use App\Modules\ServiceUsers\Support\FamilyPortalAccess;
use App\Modules\Visits\Http\Resources\FamilyVisitResource;
use App\Modules\Visits\Models\Visit;
use App\Notifications\AssignmentMessages;
use App\Support\AssignmentNotifier;
use App\Support\Time\TenantClock;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Storage;

/**
 * Everything a relative with portal access can see and do. Each piece of
 * the client's record is reduced to a family-safe shape here or in a
 * Family*Resource: staff-only content (investigation notes, the office's
 * notes to carers, stock levels, clinical scoring) never leaves the API.
 */
class FamilyPortalController extends Controller
{
    /** How far either side of today the visit lists reach. */
    private const VISIT_WINDOW_DAYS = 14;

    private const MEDICATION_RECORD_DAYS = 7;

    private const OBSERVATION_DAYS = 30;

    public function index(Request $request)
    {
        $serviceUserIds = FamilyPortalAccess::serviceUserIdsFor($request->user());

        return ServiceUserResource::collection(
            ServiceUser::whereIn('id', $serviceUserIds)->orderBy('first_name')->get()
        );
    }

    public function show(Request $request, ServiceUser $serviceUser)
    {
        $this->assertLinked($request, $serviceUser);

        $today = TenantClock::today($serviceUser->tenant_id);
        $upcomingVisits = $this->visitsBetween($serviceUser, $today, Carbon::parse($today)->addDays(self::VISIT_WINDOW_DAYS - 1)->toDateString());
        $recentVisits = $this->visitsBetween($serviceUser, Carbon::parse($today)->subDays(self::VISIT_WINDOW_DAYS)->toDateString(), Carbon::parse($today)->subDay()->toDateString(), newestFirst: true);

        $documents = $serviceUser->documents()->where('visible_to_family', true)->with('uploadedBy')->get();

        $incidents = Incident::where('service_user_id', $serviceUser->id)
            ->orderByDesc('created_at')
            ->get();

        return response()->json([
            'service_user' => (new FamilyServiceUserResource($serviceUser))->resolve($request),
            'organisation' => ['name' => $serviceUser->tenant?->name],
            'care_team' => $this->careTeam($serviceUser, $upcomingVisits->concat($recentVisits)),
            'care_plan' => $this->carePlan($serviceUser),
            'upcoming_visits' => FamilyVisitResource::collection($upcomingVisits)->resolve($request),
            'recent_visits' => FamilyVisitResource::collection($recentVisits)->resolve($request),
            'health' => $this->health($serviceUser),
            'medications' => $this->medications($serviceUser),
            'medication_records' => $this->medicationRecords($serviceUser),
            'observations' => $this->observations($serviceUser),
            'documents' => DocumentResource::collection($documents)->resolve($request),
            'incidents' => FamilyIncidentResource::collection($incidents)->resolve($request),
            'concerns' => $this->concerns($request, $serviceUser),
        ]);
    }

    /**
     * Logged as a complaint like any other (channel "online"), so it lands
     * on the Complaints page with the usual response deadline, and goes to
     * the client's care manager to pick up.
     */
    public function storeConcern(StoreFamilyConcernRequest $request, ServiceUser $serviceUser)
    {
        $contact = $this->assertLinked($request, $serviceUser);
        $today = TenantClock::today($serviceUser->tenant_id);

        $complaint = Complaint::create([
            'tenant_id' => $serviceUser->tenant_id,
            'service_user_id' => $serviceUser->id,
            'received_date' => $today,
            'complainant_name' => $request->user()->name,
            'complainant_relationship' => $contact->relationship,
            'channel' => 'online',
            'category' => $request->validated('category'),
            'severity' => 'medium',
            'description' => $request->validated('description'),
            'status' => 'received',
            'assigned_to' => $serviceUser->care_manager_id,
            'response_due_date' => Carbon::parse($today)
                ->addDays((int) TenantSettings::for($serviceUser->tenant_id, 'complaint_response_days'))
                ->toDateString(),
            'created_by' => $request->user()->id,
        ]);

        AssignmentNotifier::notify($complaint->assigned_to, AssignmentMessages::complaint($complaint));

        return response()->json(['data' => $this->concernData($complaint)], 201);
    }

    /**
     * The staff download route sits behind staff-only, so a relative needs
     * their own — limited to this client's documents marked for family.
     */
    public function downloadDocument(Request $request, ServiceUser $serviceUser, Document $document)
    {
        $this->assertLinked($request, $serviceUser);

        abort_unless(
            $document->documentable_type === $serviceUser->getMorphClass()
                && (int) $document->documentable_id === $serviceUser->id
                && $document->visible_to_family,
            404
        );
        abort_unless(Storage::disk('local')->exists($document->path), 404);

        return Storage::disk('local')->download($document->path, $document->original_filename);
    }

    private function assertLinked(Request $request, ServiceUser $serviceUser): ServiceUserContact
    {
        $contact = ServiceUserContact::where('user_id', $request->user()->id)
            ->where('service_user_id', $serviceUser->id)
            ->first();

        abort_unless($contact, 403);

        return $contact;
    }

    /**
     * One row per call: a double-up's other slots ride along in
     * groupVisits so FamilyVisitResource can name every carer on it.
     */
    private function visitsBetween(ServiceUser $serviceUser, string $from, string $to, bool $newestFirst = false): Collection
    {
        $direction = $newestFirst ? 'desc' : 'asc';

        return Visit::where('service_user_id', $serviceUser->id)
            ->whereBetween('visit_date', [$from, $to])
            ->with(['carer', 'groupVisits.carer'])
            ->orderBy('visit_date', $direction)
            ->orderBy('start_time', $direction)
            ->orderBy('slot')
            ->limit(300)
            ->get()
            ->unique(fn (Visit $visit) => $visit->group_key ?? "visit-{$visit->id}")
            ->values();
    }

    private function careTeam(ServiceUser $serviceUser, Collection $visits): array
    {
        $carers = $visits
            ->flatMap(fn (Visit $visit) => $visit->groupSlots())
            ->map(fn (Visit $slot) => $slot->carer?->name)
            ->filter()
            ->countBy()
            ->sortDesc()
            ->keys()
            ->values()
            ->all();

        return [
            'care_manager' => $serviceUser->careManager?->name,
            'carers' => $carers,
        ];
    }

    private function carePlan(ServiceUser $serviceUser): ?array
    {
        $plan = CarePlan::where('service_user_id', $serviceUser->id)
            ->where('status', 'active')
            ->with('sections')
            ->first();

        if (! $plan) {
            return null;
        }

        // The narrative plan, less the cognitive-impairment assessment, which
        // is written for clinicians rather than relatives.
        $narrative = Arr::only($plan->home_care_plan ?? [], ['about_me', 'desired_outcomes', 'goals_and_outcomes', 'needs', 'summaries']);

        return [
            'id' => $plan->id,
            'version' => $plan->version,
            'effective_from' => $plan->effective_from?->toDateString(),
            'home_care_plan' => $narrative === [] ? null : $narrative,
            'sections' => $plan->sections
                ->where('status', '!=', 'discontinued')
                ->values()
                ->map(fn ($section) => [
                    'id' => $section->id,
                    'area' => $section->area,
                    'identified_need' => $section->identified_need,
                    'goal' => $section->goal,
                    'intervention' => $section->intervention,
                    'frequency' => $section->frequency,
                    'review_date' => $section->review_date?->toDateString(),
                    'status' => $section->status,
                ])
                ->all(),
        ];
    }

    private function health(ServiceUser $serviceUser): array
    {
        $entries = $serviceUser->medicalHistory()
            ->whereIn('category', ['allergy', 'condition', 'mental_health', 'disability', 'immunisation'])
            ->orderByDesc('started_on')
            ->orderBy('name')
            ->get();

        $current = fn ($entry) => $entry->status !== 'resolved';

        return [
            'allergies' => $entries->where('category', 'allergy')->filter($current)->values()
                ->map(fn ($entry) => [
                    'id' => $entry->id,
                    'name' => $entry->name,
                    'severity' => $entry->severity,
                    'reaction' => $entry->reaction,
                ])->all(),
            'conditions' => $entries->whereIn('category', ['condition', 'mental_health', 'disability'])->filter($current)->values()
                ->map(fn ($entry) => [
                    'id' => $entry->id,
                    'name' => $entry->name,
                    'category' => $entry->category,
                    'status' => $entry->status,
                ])->all(),
            'immunisations' => $entries->where('category', 'immunisation')->values()
                ->map(fn ($entry) => [
                    'id' => $entry->id,
                    'name' => $entry->name,
                    'date' => $entry->started_on?->toDateString(),
                ])->all(),
        ];
    }

    private function medications(ServiceUser $serviceUser): array
    {
        return Medication::where('service_user_id', $serviceUser->id)
            ->where('status', 'active')
            ->whereNull('archived_at')
            ->orderBy('name')
            ->get()
            ->map(fn (Medication $medication) => [
                'id' => $medication->id,
                'name' => $medication->name,
                'strength' => $medication->strength,
                'form' => $medication->form,
                'dose' => $medication->dose,
                'route' => $medication->route,
                'frequency' => $medication->frequency,
                'schedule' => $medication->schedule ?? [],
                'instructions' => $medication->instructions,
                'is_prn' => $medication->is_prn,
                'prn_instructions' => $medication->prn_instructions,
                'prescriber' => $medication->prescriber,
                'pharmacy' => $medication->pharmacy,
            ])
            ->all();
    }

    /** The last week of the MAR chart: what was given, and why anything wasn't. */
    private function medicationRecords(ServiceUser $serviceUser): array
    {
        return MedicationAdministration::whereHas('medication', fn ($q) => $q->where('service_user_id', $serviceUser->id))
            ->whereRaw('COALESCE(administered_at, created_at) >= ?', [now()->subDays(self::MEDICATION_RECORD_DAYS)])
            ->with('medication')
            ->orderByRaw('COALESCE(administered_at, created_at) DESC')
            ->limit(200)
            ->get()
            ->map(fn (MedicationAdministration $record) => [
                'id' => $record->id,
                'medication_name' => trim("{$record->medication?->name} {$record->medication?->strength}"),
                'scheduled_time' => $record->scheduled_time ? substr($record->scheduled_time, 0, 5) : null,
                'status' => $record->status,
                'not_given_reason' => $record->not_given_reason,
                'recorded_at' => $record->administered_at ?? $record->created_at,
            ])
            ->all();
    }

    /** Readings only: NEWS2 scores and clinical alerts stay with staff. */
    private function observations(ServiceUser $serviceUser): array
    {
        return Observation::where('service_user_id', $serviceUser->id)
            ->whereNull('archived_at')
            ->where('recorded_at', '>=', now()->subDays(self::OBSERVATION_DAYS))
            ->orderByDesc('recorded_at')
            ->limit(200)
            ->get()
            ->map(fn (Observation $observation) => [
                'id' => $observation->id,
                'type' => $observation->type,
                'value' => $observation->value,
                'unit' => $observation->unit,
                'recorded_at' => $observation->recorded_at,
            ])
            ->all();
    }

    /** Concerns this relative raised — not other people's complaints. */
    private function concerns(Request $request, ServiceUser $serviceUser): array
    {
        return Complaint::where('service_user_id', $serviceUser->id)
            ->where('created_by', $request->user()->id)
            ->orderByDesc('received_date')
            ->orderByDesc('id')
            ->get()
            ->map(fn (Complaint $complaint) => $this->concernData($complaint))
            ->all();
    }

    private function concernData(Complaint $complaint): array
    {
        return [
            'id' => $complaint->id,
            'received_date' => $complaint->received_date?->toDateString(),
            'category' => $complaint->category,
            'description' => $complaint->description,
            'status' => $complaint->status,
            'outcome' => $complaint->outcome,
            'resolved_date' => $complaint->resolved_date?->toDateString(),
        ];
    }
}
