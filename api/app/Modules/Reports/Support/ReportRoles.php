<?php

namespace App\Modules\Reports\Support;

use App\Modules\Identity\Support\RoleAccess;

/**
 * Reports that need more than RoleAccess::REPORTS. A report mustn't show
 * what its own page hides: money stays with finance, safeguarding with the
 * safeguarding roles, complaints and spot checks with Audit & Management,
 * and vaccination records with the roles the access guide gives them to.
 *
 * Mirrored by `RESTRICTED_REPORT_KEYS` in web/src/modules/reports/reportCatalog.ts.
 */
class ReportRoles
{
    /** Reports with invoice, revenue, pay or cost figures. */
    public const FINANCE_REPORT_KEYS = [
        'invoices',
        'payments',
        'outstanding_balances',
        'revenue_breakdown',
        'care_hours_billed',
        'funding_utilization',
        'payroll_cost',
        'mileage_reimbursement',
        'profit_margin',
    ];

    /** Who may run a restricted report, by report key. Every other report is open to RoleAccess::REPORTS. */
    public static function restrictedTo(string $key): ?array
    {
        return match (true) {
            in_array($key, self::FINANCE_REPORT_KEYS, true) => RoleAccess::FINANCE,
            $key === 'vaccinations' => RoleAccess::VACCINATION_RECORDS,
            $key === 'safeguarding_concerns' => RoleAccess::SAFEGUARDING,
            in_array($key, ['complaints', 'spot_checks'], true) => RoleAccess::AUDIT_MANAGEMENT,
            default => null,
        };
    }
}
