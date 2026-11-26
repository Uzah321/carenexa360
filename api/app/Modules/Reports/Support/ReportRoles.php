<?php

namespace App\Modules\Reports\Support;

class ReportRoles
{
    /**
     * Broader than AnalyticsRoles/TrackingRoles — Compliance Officer and
     * HR Officer both have a genuine reason to pull these reports even
     * though they don't see the live Today dashboard or carer GPS map.
     */
    public const ALLOWED = [
        'Organization Owner',
        'Organization Admin',
        'Branch Manager',
        'Care Manager',
        'Compliance Officer',
        'HR Officer',
    ];

    /**
     * Who can run the reports that show money — everyone above except Care
     * Managers, who run the care side and stay out of finance (as they do
     * for Billing and Payroll).
     *
     * Mirrored in web/src/lib/types.ts as FINANCE_REPORT_ROLES.
     */
    public const FINANCE = [
        'Organization Owner',
        'Organization Admin',
        'Branch Manager',
        'Compliance Officer',
        'HR Officer',
    ];

    /**
     * Reports with invoice, revenue, pay or cost figures. Mirrored by the
     * `finance` flag in web/src/modules/reports/reportCatalog.ts.
     */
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
}
