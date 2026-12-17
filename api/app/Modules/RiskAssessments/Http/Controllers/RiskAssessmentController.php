<?php

namespace App\Modules\RiskAssessments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Identity\Support\RoleAccess;
use App\Modules\RiskAssessments\Http\Requests\SaveRiskAssessmentRequest;
use App\Modules\RiskAssessments\Http\Resources\RiskAssessmentResource;
use App\Modules\RiskAssessments\Models\RiskAssessment;
use App\Modules\RiskAssessments\Models\RiskAssessmentVersion;
use App\Modules\RiskAssessments\Support\RiskAssessmentPdf;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Support\RichText;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;

class RiskAssessmentController extends Controller
{
    private const RELATIONS = ['createdBy', 'updatedBy', 'currentVersion'];

    public function index(Request $request, ServiceUser $serviceUser)
    {
        abort_unless($request->user()->ownsTenant($serviceUser->tenant_id), 403);

        return RiskAssessmentResource::collection(
            $serviceUser->riskAssessments()
                ->with(['createdBy', 'updatedBy'])
                ->orderByRaw('archived_at IS NOT NULL')
                ->orderByDesc('updated_at')
                ->orderByDesc('id')
                ->get()
        );
    }

    public function store(SaveRiskAssessmentRequest $request, ServiceUser $serviceUser)
    {
        abort_unless($request->user()->ownsTenant($serviceUser->tenant_id), 403);

        $content = $this->content($request);

        $riskAssessment = DB::transaction(function () use ($request, $serviceUser, $content) {
            $riskAssessment = $serviceUser->riskAssessments()->create([
                ...Arr::except($content, 'report'),
                'tenant_id' => $serviceUser->tenant_id,
                'version' => 1,
                'created_by' => $request->user()->id,
                'updated_by' => $request->user()->id,
            ]);
            $this->recordVersion($riskAssessment, $content, $request->user());

            return $riskAssessment;
        });

        return (new RiskAssessmentResource($riskAssessment->load(self::RELATIONS)))
            ->response()
            ->setStatusCode(201);
    }

    public function show(Request $request, RiskAssessment $riskAssessment)
    {
        abort_unless($request->user()->ownsTenant($riskAssessment->tenant_id), 403);

        return new RiskAssessmentResource($riskAssessment->load(self::RELATIONS));
    }

    /** Saves the edited assessment as its next version; the one before it is kept. */
    public function update(SaveRiskAssessmentRequest $request, RiskAssessment $riskAssessment)
    {
        abort_unless($request->user()->ownsTenant($riskAssessment->tenant_id), 403);

        $content = $this->content($request);

        $saved = DB::transaction(function () use ($request, $riskAssessment, $content) {
            // Locked, so two people saving at once can't both write version 3.
            $current = RiskAssessment::whereKey($riskAssessment->id)->lockForUpdate()->firstOrFail();

            abort_if($current->archived_at !== null, 422, 'This risk assessment is archived. Restore it before editing.');
            abort_if(
                $current->version !== $request->integer('base_version'),
                409,
                "{$current->updatedBy?->name} saved a newer version while you were editing. Copy anything you need, then reopen it to carry on from their version.",
            );

            $latest = $current->currentVersion;
            $isUnchanged = collect($content)->every(fn ($value, $field) => (string) $latest?->{$field} === (string) $value);
            if ($isUnchanged) {
                return $current;
            }

            $current->update([
                ...Arr::except($content, 'report'),
                'version' => $current->version + 1,
                'updated_by' => $request->user()->id,
            ]);
            $this->recordVersion($current, $content, $request->user());

            return $current;
        });

        return new RiskAssessmentResource($saved->fresh()->load(self::RELATIONS));
    }

    public function archive(Request $request, RiskAssessment $riskAssessment)
    {
        $this->authorizeArchiving($request->user(), $riskAssessment);
        $riskAssessment->update(['archived_at' => $riskAssessment->archived_at ?? now()]);

        return new RiskAssessmentResource($riskAssessment->load(self::RELATIONS));
    }

    public function restore(Request $request, RiskAssessment $riskAssessment)
    {
        $this->authorizeArchiving($request->user(), $riskAssessment);
        $riskAssessment->update(['archived_at' => null]);

        return new RiskAssessmentResource($riskAssessment->load(self::RELATIONS));
    }

    /** Every version, newest first: who saved it, when, what changed, and its content. */
    public function versions(Request $request, RiskAssessment $riskAssessment)
    {
        abort_unless($request->user()->ownsTenant($riskAssessment->tenant_id), 403);

        $versions = $riskAssessment->versions()->with('savedBy')->orderBy('version')->get();
        $previous = null;

        $data = $versions->map(function (RiskAssessmentVersion $version) use (&$previous) {
            $row = [
                ...$version->only(['id', 'version', 'risk_name', 'risk_triggers', 'risk_management', 'report']),
                'saved_by_name' => $version->savedBy?->name,
                'saved_at' => $version->created_at,
                'changes' => $version->changedFrom($previous),
            ];
            $previous = $version;

            return $row;
        });

        return response()->json(['data' => $data->reverse()->values()]);
    }

    /** The assessment as a PDF: the current version, or `?version=` an earlier one. */
    public function pdf(Request $request, RiskAssessment $riskAssessment)
    {
        abort_unless($request->user()->ownsTenant($riskAssessment->tenant_id), 403);

        $validated = $request->validate(['version' => ['nullable', 'integer', 'min:1']]);
        $version = $riskAssessment->versions()
            ->with('savedBy')
            ->where('version', $validated['version'] ?? $riskAssessment->version)
            ->firstOrFail();

        return response(RiskAssessmentPdf::render($riskAssessment, $version), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.RiskAssessmentPdf::filename($riskAssessment, $version).'"',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    /** @return array{risk_name: string, risk_triggers: string, risk_management: string, report: ?string} */
    private function content(SaveRiskAssessmentRequest $request): array
    {
        return [
            ...$request->safe()->only(['risk_name', 'risk_triggers', 'risk_management']),
            'report' => RichText::sanitizeDocument($request->validated('report')),
        ];
    }

    private function recordVersion(RiskAssessment $riskAssessment, array $content, User $user): void
    {
        $riskAssessment->versions()->create([
            ...$content,
            'tenant_id' => $riskAssessment->tenant_id,
            'version' => $riskAssessment->version,
            'saved_by' => $user->id,
        ]);
    }

    /** Its author, or a clinical lead: the same rule as removing a medical history entry. */
    private function authorizeArchiving(User $user, RiskAssessment $riskAssessment): void
    {
        abort_unless(
            $user->ownsTenant($riskAssessment->tenant_id)
                && ($user->id === $riskAssessment->created_by || $user->hasAnyRole(RoleAccess::CLINICAL_LEADS)),
            403,
            'Only the person who wrote this risk assessment, or a clinical lead, can archive it.',
        );
    }
}
