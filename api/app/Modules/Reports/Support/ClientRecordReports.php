<?php

namespace App\Modules\Reports\Support;

use App\Modules\Assessments\Models\AssessmentResponse;
use App\Modules\CareNotes\Models\CareNote;
use App\Modules\CarePlanning\Models\CarePlan;
use App\Modules\CarePlanning\Models\CarePlanRiskAssessment;
use App\Modules\CarePlanning\Models\CarePlanSection;
use App\Modules\Incidents\Models\Incident;
use App\Modules\MedicalHistory\Models\MedicalHistoryEntry;
use App\Modules\Medications\Models\Medication;
use App\Modules\Medications\Models\MedicationAdministration;
use App\Modules\Safeguarding\Models\SafeguardingCase;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\ServiceUsers\Models\ServiceUserContact;
use App\Modules\Visits\Models\Visit;
use App\Support\Time\TenantClock;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use InvalidArgumentException;

/**
 * Reports built from a client's record rather than from day-to-day activity:
 * assessments, medical conditions, vaccinations and the detailed care report
 * for one person. Each takes the optional `service_user_id` filter; the
 * detailed care report requires it. Same {title, columns, rows} shape as
 * every other report.
 */
class ClientRecordReports
{
    private const RESUSCITATION_LABELS = [
        'for_resuscitation' => 'For resuscitation (CPR)',
        'dnacpr' => 'DNACPR in place',
    ];

    private const CONDITION_CATEGORIES = [
        'condition' => 'Condition',
        'mental_health' => 'Mental health',
        'disability' => 'Disability',
    ];

    public function __construct(private readonly array $filters) {}

    // ---- Shared helpers ---------------------------------------------------

    private function tenantId(): ?int
    {
        return auth()->user()?->tenant_id;
    }

    private function clientId(): ?int
    {
        return $this->filters['service_user_id'] ?? null;
    }

    /** @return array{0: Carbon, 1: Carbon} the report's dates as UTC instants bounding the tenant's local days */
    private function utcRange(): array
    {
        return [
            TenantClock::dayBoundsUtc($this->tenantId(), $this->filters['from'])[0],
            TenantClock::dayBoundsUtc($this->tenantId(), $this->filters['to'])[1],
        ];
    }

    private function localDateTime(?\DateTimeInterface $instant): string
    {
        return $instant ? TenantClock::local($this->tenantId(), $instant)->format('Y-m-d H:i') : '—';
    }

    private function clientName(?ServiceUser $serviceUser): string
    {
        return $serviceUser ? trim("{$serviceUser->first_name} {$serviceUser->last_name}") : '—';
    }

    private function label(?string $value): string
    {
        return $value ? ucfirst(str_replace('_', ' ', $value)) : '—';
    }

    /**
     * Narrows a client query to the branch and client filters. Register
     * reports leave discharged clients out unless one is chosen by name, so
     * the list reflects the people currently supported.
     */
    private function scopeClients(Builder $query, bool $currentOnly): Builder
    {
        return $query
            ->when($this->filters['branch_id'] ?? null, fn ($q, $branchId) => $q->where('branch_id', $branchId))
            ->when(
                $this->clientId(),
                fn ($q, $id) => $q->whereKey($id),
                fn ($q) => $currentOnly
                    ? $q->where(fn ($q) => $q->whereNull('status')->orWhere('status', '!=', 'discharged'))
                    : $q
            );
    }

    /** "Label: value; Label: value" for an assessment's answers, in the template's field order. */
    private function formatAnswers(AssessmentResponse $response, bool $scores): string
    {
        $answers = $response->answers ?? [];

        return collect($response->template?->fields ?? [])
            ->filter(fn ($field) => ($field['type'] ?? null) === 'score' ? $scores : ! $scores)
            ->map(function ($field) use ($answers) {
                $value = $answers[$field['key'] ?? ''] ?? null;
                $value = match (true) {
                    is_bool($value) => $value ? 'Yes' : 'No',
                    is_array($value) => implode(', ', $value),
                    default => trim((string) $value),
                };

                return $value === '' ? null : ($field['label'] ?? $field['key']).": {$value}";
            })
            ->filter()
            ->implode('; ');
    }

    // ---- Assessments -------------------------------------------------------

    /**
     * Every assessment completed in the period, with its scores and answers,
     * and whether it's still the client's latest of that kind or has since
     * been superseded. Drafts and archived (mis-recorded) ones are left out.
     */
    public function assessments(): array
    {
        $completed = fn () => AssessmentResponse::where('status', 'completed')
            ->whereNotNull('completed_at')
            ->whereNull('archived_at')
            ->whereHas('serviceUser', fn ($q) => $this->scopeClients($q, currentOnly: false));

        $responses = $completed()
            ->whereBetween('completed_at', $this->utcRange())
            ->with(['serviceUser', 'template', 'completedBy'])
            ->orderByDesc('completed_at')
            ->get();

        $latest = $completed()
            ->whereIn('service_user_id', $responses->pluck('service_user_id')->unique())
            ->selectRaw('service_user_id, assessment_template_id, max(completed_at) as latest')
            ->groupBy('service_user_id', 'assessment_template_id')
            ->get()
            ->mapWithKeys(fn ($r) => ["{$r->service_user_id}:{$r->assessment_template_id}" => Carbon::parse($r->latest)]);

        return [
            'title' => 'Assessments',
            'columns' => [
                ['key' => 'completed', 'label' => 'Completed'],
                ['key' => 'client', 'label' => 'Client'],
                ['key' => 'assessment', 'label' => 'Assessment'],
                ['key' => 'category', 'label' => 'Category'],
                ['key' => 'scores', 'label' => 'Scores'],
                ['key' => 'answers', 'label' => 'Answers'],
                ['key' => 'completed_by', 'label' => 'Completed By'],
                ['key' => 'latest', 'label' => 'Latest?'],
            ],
            'rows' => $responses
                ->sortBy(fn (AssessmentResponse $r) => mb_strtolower($this->clientName($r->serviceUser)))
                ->map(fn (AssessmentResponse $r) => [
                    'completed' => $this->localDateTime($r->completed_at),
                    'client' => $this->clientName($r->serviceUser),
                    'assessment' => $r->template->name ?? '—',
                    'category' => $r->template?->category ? $this->label($r->template->category) : '—',
                    'scores' => $this->formatAnswers($r, scores: true) ?: '—',
                    'answers' => $this->formatAnswers($r, scores: false) ?: '—',
                    'completed_by' => $r->completedBy->name ?? '—',
                    'latest' => $latest->get("{$r->service_user_id}:{$r->assessment_template_id}")?->equalTo($r->completed_at)
                        ? 'Latest'
                        : 'Superseded',
                ])
                ->values(),
        ];
    }

    // ---- Medical history ---------------------------------------------------

    /** Every condition, mental health condition and disability on record, current ones first. */
    public function medicalConditions(): array
    {
        $statusOrder = ['active' => 0, 'in_remission' => 1, 'resolved' => 2];

        $entries = MedicalHistoryEntry::whereIn('category', array_keys(self::CONDITION_CATEGORIES))
            ->whereHas('serviceUser', fn ($q) => $this->scopeClients($q, currentOnly: true))
            ->with('serviceUser')
            ->get()
            ->sortBy([
                fn ($a, $b) => strcasecmp($this->clientName($a->serviceUser), $this->clientName($b->serviceUser)),
                fn ($a, $b) => ($statusOrder[$a->status] ?? 0) <=> ($statusOrder[$b->status] ?? 0),
                fn ($a, $b) => strcasecmp($a->name, $b->name),
            ]);

        return [
            'title' => 'Medical Condition Summary',
            'columns' => [
                ['key' => 'client', 'label' => 'Client'],
                ['key' => 'condition', 'label' => 'Condition'],
                ['key' => 'type', 'label' => 'Type'],
                ['key' => 'status', 'label' => 'Status'],
                ['key' => 'since', 'label' => 'Diagnosed / Since'],
                ['key' => 'resolved', 'label' => 'Resolved'],
                ['key' => 'diagnosed_by', 'label' => 'Diagnosed By'],
                ['key' => 'notes', 'label' => 'Notes / Support Needed'],
            ],
            'rows' => $entries->map(fn (MedicalHistoryEntry $e) => [
                'client' => $this->clientName($e->serviceUser),
                'condition' => $e->name,
                'type' => self::CONDITION_CATEGORIES[$e->category],
                'status' => $e->status ? $this->label($e->status) : 'Ongoing',
                'since' => $e->started_on?->toDateString() ?? '—',
                'resolved' => $e->ended_on?->toDateString() ?? '—',
                'diagnosed_by' => $e->provider ?: '—',
                'notes' => $e->notes ?: '—',
            ])->values(),
        ];
    }

    /** Every vaccination on record, grouped by vaccine so one type can be checked across all clients. */
    public function vaccinations(): array
    {
        $entries = MedicalHistoryEntry::where('category', 'immunisation')
            ->whereHas('serviceUser', fn ($q) => $this->scopeClients($q, currentOnly: true))
            ->with(['serviceUser', 'recorder'])
            ->get()
            ->sortBy([
                fn ($a, $b) => strcasecmp($a->name, $b->name),
                fn ($a, $b) => ($b->started_on?->timestamp ?? 0) <=> ($a->started_on?->timestamp ?? 0),
                fn ($a, $b) => strcasecmp($this->clientName($a->serviceUser), $this->clientName($b->serviceUser)),
            ]);

        return [
            'title' => 'Vaccination Records',
            'columns' => [
                ['key' => 'vaccine', 'label' => 'Vaccine'],
                ['key' => 'client', 'label' => 'Client'],
                ['key' => 'date_given', 'label' => 'Date Given'],
                ['key' => 'given_by', 'label' => 'Given By / Where'],
                ['key' => 'notes', 'label' => 'Notes'],
                ['key' => 'recorded_by', 'label' => 'Recorded By'],
            ],
            'rows' => $entries->map(fn (MedicalHistoryEntry $e) => [
                'vaccine' => $e->name,
                'client' => $this->clientName($e->serviceUser),
                'date_given' => $e->started_on?->toDateString() ?? 'Not recorded',
                'given_by' => $e->provider ?: '—',
                'notes' => $e->notes ?: '—',
                'recorded_by' => $e->recorder->name ?? '—',
            ])->values(),
        ];
    }

    // ---- Detailed care report ----------------------------------------------

    /**
     * Everything about one person's care on a single printout: who they
     * are, their contacts, medical history, care plan, medicines and latest
     * assessments as they stand today, then their visits, medication
     * records, incidents, safeguarding concerns and notes for the period.
     */
    public function detailedCare(): array
    {
        if (! $this->clientId()) {
            throw new InvalidArgumentException('Choose a client for the detailed care report.');
        }

        $client = ServiceUser::with(['branch', 'careManager', 'funder'])->findOrFail($this->clientId());

        $rows = collect()
            ->concat($this->personalDetails($client))
            ->concat($this->contactRows($client))
            ->concat($this->medicalHistoryRows($client))
            ->concat($this->carePlanRows($client))
            ->concat($this->medicationRows($client))
            ->concat($this->latestAssessmentRows($client))
            ->concat($this->visitRows($client))
            ->concat($this->medicationRecordRows($client))
            ->concat($this->incidentRows($client))
            ->concat($this->safeguardingRows($client))
            ->concat($this->noteRows($client));

        return [
            'title' => 'Detailed Care Report',
            'columns' => [
                ['key' => 'section', 'label' => 'Section'],
                ['key' => 'date', 'label' => 'Date'],
                ['key' => 'item', 'label' => 'Item'],
                ['key' => 'details', 'label' => 'Details'],
            ],
            'rows' => $rows->values(),
        ];
    }

    private function row(string $section, ?string $date, string $item, ?string $details): array
    {
        return ['section' => $section, 'date' => $date ?: '—', 'item' => $item, 'details' => $details ?: '—'];
    }

    /** Joins the non-empty parts with " · ". */
    private function join(array $parts): string
    {
        return implode(' · ', array_filter(array_map(fn ($p) => is_string($p) ? trim($p) : $p, $parts)));
    }

    private function personalDetails(ServiceUser $su): Collection
    {
        $allergies = implode(', ', $su->allergies ?? []) ?: ($su->no_known_allergies ? 'No known allergies' : null);
        $resuscitation = $su->resuscitation_status
            ? $this->join([self::RESUSCITATION_LABELS[$su->resuscitation_status] ?? $this->label($su->resuscitation_status), $su->resuscitation_notes])
            : null;

        $details = [
            'Name' => $su->preferred_name ? "{$this->clientName($su)} (known as {$su->preferred_name})" : $this->clientName($su),
            'Date of birth' => $su->date_of_birth ? $su->date_of_birth->toDateString()." (age {$su->date_of_birth->age})" : null,
            'NHS number' => $su->nhs_number,
            'Status' => $su->status ? $this->label($su->status) : null,
            'Address' => $su->address,
            'Phone' => $su->phone,
            'Email' => $su->email,
            'Language' => $su->language,
            'Branch' => $su->branch?->name,
            'Care manager' => $su->careManager?->name,
            'Funding' => $su->funder?->name ?? $su->funding_source,
            'Resuscitation' => $resuscitation,
            'Allergies' => $allergies,
            'Conditions' => implode(', ', $su->diagnoses ?? []),
            'Disabilities' => implode(', ', $su->disabilities ?? []),
            'Mobility' => $su->mobility_notes,
            'Communication needs' => $su->communication_needs,
            'Dietary needs' => $su->dietary_needs,
            'Cultural preferences' => $su->cultural_preferences,
            'Religious requirements' => $su->religious_requirements,
            'Behavioural considerations' => $su->behavioural_considerations,
            'Preferred routines' => $su->preferred_routines,
            'Capacity and consent' => $su->capacity_consent_notes,
        ];

        return collect($details)
            ->filter(fn ($value) => filled($value))
            ->map(fn ($value, $item) => $this->row('Personal details', null, $item, $value))
            ->values();
    }

    private function contactRows(ServiceUser $su): Collection
    {
        return $su->contacts()->orderBy('type')->orderBy('name')->get()
            ->map(fn (ServiceUserContact $c) => $this->row(
                'Contacts',
                null,
                $c->type ? "{$c->name} (".($c->type === 'gp' ? 'GP' : $this->label($c->type)).')' : $c->name,
                $this->join([$c->relationship, $c->phone, $c->email, $c->notes]),
            ));
    }

    private function medicalHistoryRows(ServiceUser $su): Collection
    {
        $order = array_flip(MedicalHistoryEntry::CATEGORIES);

        return $su->medicalHistory()->get()
            ->sortBy([
                fn ($a, $b) => $order[$a->category] <=> $order[$b->category],
                fn ($a, $b) => ($b->started_on?->timestamp ?? 0) <=> ($a->started_on?->timestamp ?? 0),
            ])
            ->map(fn (MedicalHistoryEntry $e) => $this->row(
                'Medical history',
                $e->started_on?->toDateString(),
                $e->name,
                $this->join([
                    $this->label($e->category),
                    $e->status ? $this->label($e->status) : null,
                    $e->severity ? $this->label($e->severity) : null,
                    $e->reaction ? "Reaction: {$e->reaction}" : null,
                    $e->relationship,
                    $e->provider,
                    $e->notes,
                ]),
            ));
    }

    private function carePlanRows(ServiceUser $su): Collection
    {
        $plan = CarePlan::where('service_user_id', $su->id)
            ->where('status', 'active')
            ->with(['sections', 'riskAssessments'])
            ->latest('version')
            ->first();

        if (! $plan) {
            return collect([$this->row('Care plan', null, 'Care plan', 'No active care plan')]);
        }

        return collect([$this->row('Care plan', $plan->effective_from?->toDateString(), "Version {$plan->version}", $plan->notes ?: 'Active')])
            ->concat($plan->sections->map(fn (CarePlanSection $s) => $this->row(
                'Care plan',
                $s->review_date?->toDateString(),
                $this->label($s->area),
                $this->join([
                    $s->identified_need ? "Need: {$s->identified_need}" : null,
                    $s->goal ? "Goal: {$s->goal}" : null,
                    $s->intervention ? "Support: {$s->intervention}" : null,
                    $s->frequency ? "How often: {$s->frequency}" : null,
                    $s->equipment ? "Equipment: {$s->equipment}" : null,
                ]),
            )))
            ->concat($plan->riskAssessments->map(function (CarePlanRiskAssessment $ra) {
                $score = $ra->residualRiskScore() ?? $ra->riskScore();

                return $this->row(
                    'Risk assessment',
                    $ra->review_date?->toDateString(),
                    $ra->hazard ?: $this->label($ra->risk_type ?? $ra->area),
                    $this->join([
                        $score ? "Risk score {$score}" : 'Not scored',
                        $ra->existing_controls ? "Controls: {$ra->existing_controls}" : null,
                        $ra->further_actions ? "Further actions: {$ra->further_actions}" : null,
                    ]),
                );
            }));
    }

    private function medicationRows(ServiceUser $su): Collection
    {
        return Medication::where('service_user_id', $su->id)
            ->where('status', 'active')
            ->whereNull('archived_at')
            ->orderBy('name')
            ->get()
            ->map(fn (Medication $m) => $this->row(
                'Current medication',
                $m->start_date?->toDateString(),
                trim("{$m->name} {$m->strength}"),
                $this->join([
                    $m->dose,
                    $m->route,
                    $m->frequency,
                    $m->is_prn ? 'PRN (as needed)' : null,
                    $m->is_controlled_drug ? 'Controlled drug' : null,
                    $m->instructions,
                ]),
            ));
    }

    /** The most recent completed assessment of each kind, whenever it was done. */
    private function latestAssessmentRows(ServiceUser $su): Collection
    {
        return AssessmentResponse::where('service_user_id', $su->id)
            ->where('status', 'completed')
            ->whereNotNull('completed_at')
            ->whereNull('archived_at')
            ->with(['template', 'completedBy'])
            ->orderByDesc('completed_at')
            ->get()
            ->unique('assessment_template_id')
            ->map(fn (AssessmentResponse $r) => $this->row(
                'Latest assessments',
                $this->localDateTime($r->completed_at),
                $r->template->name ?? 'Assessment',
                $this->join([
                    $this->formatAnswers($r, scores: true),
                    $this->formatAnswers($r, scores: false),
                    $r->completedBy ? "Completed by {$r->completedBy->name}" : null,
                ]),
            ))
            ->values();
    }

    private function visitRows(ServiceUser $su): Collection
    {
        $visits = Visit::where('service_user_id', $su->id)
            ->whereBetween('visit_date', [$this->filters['from'], $this->filters['to']])
            ->with('carer')
            ->get();

        if ($visits->isEmpty()) {
            return collect([$this->row('Visits in period', null, 'Visits', 'No visits in this period')]);
        }

        $counts = collect(Visit::STATUSES)
            ->map(fn ($status) => [$status, $visits->where('status', $status)->count()])
            ->filter(fn ($pair) => $pair[1] > 0)
            ->map(fn ($pair) => "{$pair[1]} ".str_replace('_', ' ', $pair[0]))
            ->implode(', ');

        $carers = $visits->pluck('carer.name')->filter()->countBy()->sortDesc()
            ->map(fn ($n, $name) => "{$name} ({$n})")
            ->implode(', ');

        return collect([
            $this->row('Visits in period', null, 'Visits', "{$visits->count()} visits: {$counts}"),
            $this->row('Visits in period', null, 'Carers', $carers ?: 'None assigned'),
        ]);
    }

    private function medicationRecordRows(ServiceUser $su): Collection
    {
        $records = MedicationAdministration::whereHas('medication', fn ($q) => $q->where('service_user_id', $su->id))
            ->whereRaw('COALESCE(administered_at, created_at) BETWEEN ? AND ?', $this->utcRange())
            ->get();

        if ($records->isEmpty()) {
            return collect();
        }

        $byStatus = $records->countBy('status')->sortDesc()
            ->map(fn ($n, $status) => "{$n} ".str_replace('_', ' ', $status))
            ->implode(', ');

        $reasons = $records->pluck('not_given_reason')->filter()->countBy()->sortDesc()
            ->map(fn ($n, $reason) => str_replace('_', ' ', $reason)." ({$n})")
            ->implode(', ');

        return collect([
            $this->row('Medication records in period', null, 'Doses recorded', "{$records->count()}: {$byStatus}"),
            ...($reasons ? [$this->row('Medication records in period', null, 'Reasons not given', $reasons)] : []),
        ]);
    }

    private function incidentRows(ServiceUser $su): Collection
    {
        return Incident::where('service_user_id', $su->id)
            ->whereBetween('created_at', $this->utcRange())
            ->with('reportedBy')
            ->orderBy('created_at')
            ->get()
            ->map(fn (Incident $i) => $this->row(
                'Incidents in period',
                $this->localDateTime($i->created_at),
                $this->label($i->type).($i->severity ? ' ('.str_replace('_', ' ', $i->severity).')' : ''),
                $this->join([
                    $i->description,
                    $i->immediate_action ? "Action: {$i->immediate_action}" : null,
                    $i->reportedBy ? "Reported by {$i->reportedBy->name}" : null,
                    'Status: '.str_replace('_', ' ', $i->status),
                ]),
            ));
    }

    private function safeguardingRows(ServiceUser $su): Collection
    {
        return SafeguardingCase::where('service_user_id', $su->id)
            ->whereBetween('created_at', $this->utcRange())
            ->orderBy('created_at')
            ->get()
            ->map(fn (SafeguardingCase $c) => $this->row(
                'Safeguarding in period',
                $this->localDateTime($c->created_at),
                $c->concern_type ? $this->label($c->concern_type) : 'Safeguarding concern',
                $this->join([
                    $c->immediate_risk ? 'Immediate risk' : null,
                    'Status: '.str_replace('_', ' ', $c->status),
                ]),
            ));
    }

    /** Visit notes and care notes for the period, oldest first. */
    private function noteRows(ServiceUser $su): Collection
    {
        $visitNotes = Visit::where('service_user_id', $su->id)
            ->whereBetween('visit_date', [$this->filters['from'], $this->filters['to']])
            ->whereNotNull('notes')->where('notes', '!=', '')
            ->with('carer')
            ->get()
            ->map(fn (Visit $v) => [
                'sort' => $v->check_out_at ?? TenantClock::wallClock($this->tenantId(), $v->visit_date->toDateString(), $v->start_time),
                'row' => $this->row(
                    'Notes in period',
                    $v->check_out_at ? $this->localDateTime($v->check_out_at) : $v->visit_date->toDateString().' '.substr($v->start_time, 0, 5),
                    'Visit note'.($v->carer ? " by {$v->carer->name}" : ''),
                    $v->notes,
                ),
            ]);

        $careNotes = CareNote::where('service_user_id', $su->id)
            ->whereBetween('created_at', $this->utcRange())
            ->with('author')
            ->get()
            ->map(fn (CareNote $n) => [
                'sort' => $n->created_at,
                'row' => $this->row(
                    'Notes in period',
                    $this->localDateTime($n->created_at),
                    ($n->audio_path ? 'Voice note' : 'Care note').($n->author ? " by {$n->author->name}" : ''),
                    $n->caption ?: ($n->audio_path ? '(voice recording)' : null),
                ),
            ]);

        return $visitNotes->concat($careNotes)
            ->sortBy(fn ($n) => $n['sort']->getTimestamp())
            ->pluck('row')
            ->values();
    }
}
