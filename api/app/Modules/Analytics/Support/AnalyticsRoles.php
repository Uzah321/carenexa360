<?php

namespace App\Modules\Analytics\Support;

class AnalyticsRoles
{
    public const ALLOWED = [
        'Organization Owner',
        'Organization Admin',
        'Branch Manager',
        'Care Manager',
        'Finance Officer',
    ];

    /**
     * Who sees the money on the Operations Dashboard (revenue, outstanding
     * invoices) — everyone above except Care Managers, who stay out of
     * finance. The figures come back null for anyone else, and the
     * dashboard hides them.
     */
    public const FINANCE_FIGURES = [
        'Organization Owner',
        'Organization Admin',
        'Branch Manager',
        'Finance Officer',
    ];
}
