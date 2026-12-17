<?php

namespace App\Modules\Reports\Support;

use App\Modules\Assessments\Models\AssessmentResponse;
use App\Modules\Billing\Models\Invoice;
use App\Modules\Billing\Models\InvoiceLineItem;
use App\Modules\CareNotes\Models\CareNote;
use App\Modules\CarePlanning\Models\CarePlan;
use App\Modules\CarePlanning\Models\CarePlanRiskAssessment;
use App\Modules\CarePlanning\Models\CarePlanSection;
use App\Modules\Consent\Models\ConsentRecord;
use App\Modules\Consent\Models\MentalCapacityAssessment;
use App\Modules\Hr\Models\LeaveRequest;
use App\Modules\Incidents\Models\Incident;
use App\Modules\MedicalHistory\Models\MedicalHistoryEntry;
use App\Modules\Medications\Models\Medication;
use App\Modules\Medications\Models\MedicationAdministration;
use App\Modules\Observations\Models\ClinicalAlert;
use App\Modules\Observations\Models\Observation;
use App\Modules\Payroll\Models\Payslip;
use App\Modules\Quality\Models\Complaint;
use App\Modules\Quality\Models\SpotCheck;
use App\Modules\RiskAssessments\Models\RiskAssessment;
use App\Modules\Rostering\Models\Shift;
use App\Modules\Safeguarding\Models\SafeguardingCase;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\ServiceUsers\Models\ServiceUserContact;
use App\Modules\Staff\Models\StaffProfile;
use App\Modules\Tracking\Models\CarerLocation;
use App\Modules\Tracking\Models\DutyPeriod;
use App\Modules\Training\Models\TrainingRecord;
use App\Modules\Visits\Models\Visit;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Narrows every report to one client, whichever report it is.
 *
 * While a report runs for a client, every query on a record that belongs to
 * a client (visits, notes, medicines, observations, incidents, invoices…)
 * is limited to that client, and every query on a record that belongs to a
 * member of staff (training, leave, shifts, pay, attendance…) is limited to
 * the client's carers: their care team, their care manager, and anyone who
 * visited them in the report's period. So a new report is filtered too,
 * without each one having to remember to.
 *
 * Off (no client) outside report generation, and after each report.
 */
class ReportClientFilter
{
    private ?int $clientId = null;

    private ?string $from = null;

    private ?string $to = null;

    /** @var array<int>|null */
    private ?array $staffIds = null;

    /** Records that belong to a client, and the column naming them. */
    private const CLIENT_OWNED = [
        Visit::class => 'service_user_id',
        CareNote::class => 'service_user_id',
        CarePlan::class => 'service_user_id',
        ClinicalAlert::class => 'service_user_id',
        Complaint::class => 'service_user_id',
        ConsentRecord::class => 'service_user_id',
        MentalCapacityAssessment::class => 'service_user_id',
        Incident::class => 'service_user_id',
        Invoice::class => 'service_user_id',
        MedicalHistoryEntry::class => 'service_user_id',
        Medication::class => 'service_user_id',
        Observation::class => 'service_user_id',
        RiskAssessment::class => 'service_user_id',
        SafeguardingCase::class => 'service_user_id',
        SpotCheck::class => 'service_user_id',
        AssessmentResponse::class => 'service_user_id',
        ServiceUserContact::class => 'service_user_id',
        ServiceUser::class => 'id',
    ];

    /** Records that belong to a client through their parent record. */
    private const CLIENT_OWNED_VIA = [
        MedicationAdministration::class => 'medication',
        CarePlanSection::class => 'carePlan',
        CarePlanRiskAssessment::class => 'carePlan',
        InvoiceLineItem::class => 'invoice',
    ];

    /** Records that belong to a member of staff. */
    private const STAFF_OWNED = [
        StaffProfile::class => 'user_id',
        TrainingRecord::class => 'user_id',
        LeaveRequest::class => 'user_id',
        Shift::class => 'user_id',
        Payslip::class => 'user_id',
        DutyPeriod::class => 'user_id',
        CarerLocation::class => 'user_id',
    ];

    /** Registers the scopes once, at boot. They do nothing until a client is set. */
    public static function register(): void
    {
        $scope = fn (Closure $apply) => function (Builder $query) use ($apply) {
            $filter = app(self::class);
            if ($filter->clientId !== null) {
                $apply($query, $filter);
            }
        };

        foreach (self::CLIENT_OWNED as $model => $column) {
            $model::addGlobalScope('report_client', $scope(
                fn (Builder $q, self $f) => $q->where($q->getModel()->qualifyColumn($column), $f->clientId)
            ));
        }

        foreach (self::CLIENT_OWNED_VIA as $model => $relation) {
            $model::addGlobalScope('report_client', $scope(fn (Builder $q) => $q->whereHas($relation)));
        }

        foreach (self::STAFF_OWNED as $model => $column) {
            $model::addGlobalScope('report_client', $scope(
                fn (Builder $q, self $f) => $q->whereIn($q->getModel()->qualifyColumn($column), $f->staffIds())
            ));
        }
    }

    /**
     * Runs a report narrowed to one client (or not at all, with null), and
     * always switches the filter off again afterwards.
     *
     * @template T
     *
     * @param  callable(): T  $report
     * @return T
     */
    public function run(?int $clientId, string $from, string $to, callable $report): mixed
    {
        $this->clientId = $clientId;
        $this->from = $from;
        $this->to = $to;
        $this->staffIds = null;

        try {
            return $report();
        } finally {
            $this->clientId = null;
            $this->staffIds = null;
        }
    }

    /** @return array<int> */
    public function staffIds(): array
    {
        if ($this->staffIds !== null) {
            return $this->staffIds;
        }

        // Plain table queries: these mustn't go through the scopes being built.
        $team = DB::table('service_user_carer')->where('service_user_id', $this->clientId)->pluck('user_id');
        $manager = DB::table('service_users')->where('id', $this->clientId)->pluck('care_manager_id');
        $visited = DB::table('visits')
            ->where('service_user_id', $this->clientId)
            ->whereBetween('visit_date', [$this->from, $this->to])
            ->whereNotNull('carer_id')
            ->pluck('carer_id');

        return $this->staffIds = $team->concat($manager)->concat($visited)
            ->filter()
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values()
            ->all() ?: [0];
    }
}
