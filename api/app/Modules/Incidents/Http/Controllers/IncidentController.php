<?php

namespace App\Modules\Incidents\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Identity\Support\RoleAccess;
use App\Modules\Incidents\Http\Requests\StoreIncidentRequest;
use App\Modules\Incidents\Http\Requests\UpdateIncidentRequest;
use App\Modules\Incidents\Http\Resources\IncidentResource;
use App\Modules\Incidents\Models\Incident;
use App\Modules\Visits\Models\Visit;
use App\Notifications\AssignmentMessages;
use App\Support\AssignmentNotifier;
use Illuminate\Http\Request;

class IncidentController extends Controller
{
    /**
     * Anyone can report an incident, but only RoleAccess::INCIDENT_MANAGEMENT
     * sees everyone's — the rest see the ones they reported themselves.
     */
    public function index(Request $request)
    {
        $user = $request->user();

        $incidents = Incident::with(['serviceUser', 'reportedBy', 'assignedTo'])
            ->when(! $user->hasAnyRole(RoleAccess::INCIDENT_MANAGEMENT), fn ($q) => $q->where('reported_by', $user->id))
            ->when($request->query('service_user_id'), fn ($q, $id) => $q->where('service_user_id', $id))
            ->when($request->query('status'), fn ($q, $status) => $q->where('status', $status))
            ->when($request->query('severity'), fn ($q, $severity) => $q->where('severity', $severity))
            ->orderByDesc('created_at')
            ->paginate(20);

        return IncidentResource::collection($incidents);
    }

    public function store(StoreIncidentRequest $request)
    {
        $attributes = $request->validated();

        // Flagged from a visit: it's about that visit's client.
        $visit = isset($attributes['visit_id']) ? Visit::find($attributes['visit_id']) : null;
        if ($visit) {
            $attributes['service_user_id'] = $visit->service_user_id;
        }

        $incident = Incident::create([
            ...$attributes,
            'tenant_id' => $request->user()->tenant_id,
            'status' => 'reported',
            'reported_by' => $request->user()->id,
        ]);

        AssignmentNotifier::notify($incident->assigned_to, AssignmentMessages::incident($incident));

        // A carer flagging something during a call needs a manager to see it
        // now, not whenever someone next opens the Incidents page.
        if ($visit) {
            $this->alertManagers($incident, $request->user());
        }

        return (new IncidentResource($incident->load(['serviceUser', 'reportedBy', 'assignedTo'])))
            ->response()
            ->setStatusCode(201);
    }

    public function show(Request $request, Incident $incident)
    {
        $user = $request->user();
        abort_unless($user->ownsTenant($incident->tenant_id), 403);
        abort_unless($user->hasAnyRole(RoleAccess::INCIDENT_MANAGEMENT) || $incident->reported_by === $user->id, 403);

        return new IncidentResource($incident->load(['serviceUser', 'reportedBy', 'assignedTo', 'reviewedBy']));
    }

    public function update(UpdateIncidentRequest $request, Incident $incident)
    {
        abort_unless($request->user()->ownsTenant($incident->tenant_id), 403);
        abort_unless($request->user()->hasAnyRole(RoleAccess::INCIDENT_MANAGEMENT), 403);

        $attributes = $request->validated();

        if (($attributes['status'] ?? null) === 'reviewed' && $incident->status !== 'reviewed') {
            $attributes['reviewed_by'] = $request->user()->id;
            $attributes['reviewed_at'] = now();
        }

        if (($attributes['status'] ?? null) === 'closed' && $incident->status !== 'closed') {
            $attributes['closed_at'] = now();
        }

        $previousAssignee = $incident->assigned_to;
        $incident->update($attributes);

        AssignmentNotifier::notifyIfChanged($previousAssignee, $incident->assigned_to, AssignmentMessages::incident($incident));

        return new IncidentResource($incident->fresh()->load(['serviceUser', 'reportedBy', 'assignedTo', 'reviewedBy']));
    }

    /**
     * Hides an incident from the active list without losing it — these can
     * be produced in a CQC/safeguarding audit, so a mis-logged entry gets
     * archived rather than deleted outright. Distinct from `status`, which
     * tracks the investigation workflow, not visibility.
     */
    public function archive(Request $request, Incident $incident)
    {
        abort_unless($request->user()->ownsTenant($incident->tenant_id), 403);
        abort_unless($request->user()->hasAnyRole(RoleAccess::INCIDENT_MANAGEMENT), 403);

        $validated = $request->validate(['archived' => ['required', 'boolean']]);

        $incident->update(['archived_at' => $validated['archived'] ? now() : null]);

        return new IncidentResource($incident->fresh()->load(['serviceUser', 'reportedBy', 'assignedTo', 'reviewedBy']));
    }

    /** Emails the organisation's managers (not the reporter) about a concern flagged from a visit. */
    protected function alertManagers(Incident $incident, User $reporter): void
    {
        $managers = User::where('tenant_id', $incident->tenant_id)
            ->whereKeyNot($reporter->id)
            ->whereKeyNot($incident->assigned_to ?? 0) // already told by the assignment email
            ->whereHas('roles', fn ($q) => $q
                ->whereIn('name', RoleAccess::CARE_LEADS)
                ->where('roles.tenant_id', $incident->tenant_id))
            ->get();

        $message = AssignmentMessages::concernFlagged($incident, $reporter);

        $managers->each(fn (User $manager) => AssignmentNotifier::notify($manager, $message));
    }
}
