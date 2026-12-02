<?php

namespace App\Modules\Identity\Support;

use App\Modules\Identity\Support\DefaultRoles as R;

/**
 * Which roles reach which part of the app. This is the single place access
 * is decided; every controller check reads one of these lists, and
 * web/src/lib/access.ts mirrors them for the UI.
 *
 * Follows the role-based access guide the roles were modelled on. Each
 * section of that guide maps to the screens here that do the same job.
 * Where we deliberately differ:
 *  - Manager can also edit staff records and approve leave.
 *  - Its "Privacy Dashboard" is our Audit Log.
 *  - Safeguarding, which the guide doesn't mention, goes to the care leads
 *    (Administrator, Manager, Operations Management).
 *  - Everyone keeps their own self-service: My Day and their own visits,
 *    reporting incidents, requesting leave, their own training record and
 *    payslips, and reading announcements.
 *
 * A platform admin passes every check (User::hasAnyRole).
 */
class RoleAccess
{
    /** Clients' records: profile, care plans, assessments, notes, medication, documents. */
    public const SERVICE_USERS = [R::ADMINISTRATOR, R::MANAGER, R::PRIVACY_OFFICER, R::OPERATIONS_MANAGEMENT, R::STAFF_ALLOCATION, R::NURSE_SENIOR_CARER];

    /**
     * Creating, moving, reassigning and cancelling visits; the Schedule,
     * Visits and Rostering pages; and seeing every carer's visits rather
     * than only your own.
     */
    public const SCHEDULING = [R::ADMINISTRATOR, R::MANAGER, R::OPERATIONS_MANAGEMENT, R::STAFF_ALLOCATION, R::NURSE_SENIOR_CARER];

    /** Operations Dashboard, Today and the Live Map. */
    public const OPERATIONS_DASHBOARD = [R::ADMINISTRATOR, R::MANAGER, R::OPERATIONS_MANAGEMENT, R::STAFF_ALLOCATION, R::NURSE_SENIOR_CARER];

    /** Invoices, funders, payroll, and any figure with money in it (dashboard revenue, finance reports). */
    public const FINANCE = [R::ADMINISTRATOR, R::MANAGER, R::STAFF_ALLOCATION];

    /** The Staff page (the directory). */
    public const STAFF_DIRECTORY = [R::ADMINISTRATOR, R::MANAGER, R::OPERATIONS_MANAGEMENT, R::NURSE_SENIOR_CARER];

    /** Adding staff, editing their records, HR fields (pay, start date) and employment documents. */
    public const STAFF_RECORDS = [R::ADMINISTRATOR, R::MANAGER, R::OPERATIONS_MANAGEMENT];

    /** Everyone's leave, and approving or refusing it. */
    public const LEAVE_MANAGEMENT = [R::ADMINISTRATOR, R::MANAGER];

    /** Courses, and recording or viewing everyone's training. */
    public const TRAINING_MANAGEMENT = [R::ADMINISTRATOR, R::MANAGER];

    /** Recruitment & compliance: the Compliance page's requirements and evidence. */
    public const RECRUITMENT_COMPLIANCE = [R::ADMINISTRATOR, R::MANAGER, R::OPERATIONS_MANAGEMENT];

    /** The Reports page. Some reports narrow this further (ReportRoles). */
    public const REPORTS = [R::ADMINISTRATOR, R::MANAGER, R::OPERATIONS_MANAGEMENT, R::STAFF_ALLOCATION, R::NURSE_SENIOR_CARER];

    /** Vaccination records report. */
    public const VACCINATION_RECORDS = [R::ADMINISTRATOR, R::MANAGER];

    /**
     * Every incident, and reviewing, assigning and closing them. Anyone can
     * report one and see what they reported.
     */
    public const INCIDENT_MANAGEMENT = [R::ADMINISTRATOR, R::MANAGER, R::OPERATIONS_MANAGEMENT, R::STAFF_ALLOCATION, R::NURSE_SENIOR_CARER];

    /** Posting and pinning announcements. Everyone can read them. */
    public const MESSAGES = [R::ADMINISTRATOR, R::MANAGER, R::OPERATIONS_MANAGEMENT, R::STAFF_ALLOCATION, R::NURSE_SENIOR_CARER];

    /** Audit & Management: complaints and spot checks. */
    public const AUDIT_MANAGEMENT = [R::ADMINISTRATOR, R::MANAGER];

    /** The Audit Log: Audit & Management, plus the Privacy Officer's privacy dashboard. */
    public const AUDIT_LOG = [R::ADMINISTRATOR, R::MANAGER, R::PRIVACY_OFFICER];

    /** Safeguarding cases, kept apart from ordinary incidents and stricter. */
    public const SAFEGUARDING = [R::ADMINISTRATOR, R::MANAGER, R::OPERATIONS_MANAGEMENT];

    // System Settings, one list per section.

    public const COMPANY_DETAILS = [R::ADMINISTRATOR, R::MANAGER, R::OPERATIONS_MANAGEMENT, R::STAFF_ALLOCATION];

    public const GENERAL_SETTINGS = [R::ADMINISTRATOR];

    public const LOCATIONS = [R::ADMINISTRATOR];

    public const DATA_MAINTENANCE = [R::ADMINISTRATOR];

    /** Initial assessment checklist: creating assessment templates. */
    public const ASSESSMENT_CHECKLIST = [R::ADMINISTRATOR, R::MANAGER, R::OPERATIONS_MANAGEMENT];

    public const REFERENCE_DATA = [R::ADMINISTRATOR, R::MANAGER, R::OPERATIONS_MANAGEMENT, R::STAFF_ALLOCATION];

    public const CARE_PATHWAY = [R::ADMINISTRATOR, R::MANAGER];

    /** Anyone who can open at least one System Settings section. */
    public const SETTINGS = [R::ADMINISTRATOR, R::MANAGER, R::OPERATIONS_MANAGEMENT, R::STAFF_ALLOCATION];

    // Administration.

    /**
     * User Roles & Permissions, giving any role, deactivating or deleting a
     * sign-in account, and deactivating or deleting a client.
     */
    public const ADMINISTRATION = [R::ADMINISTRATOR];

    // Finer-grained care decisions.

    /** Deleting someone else's care note, and the email when a carer flags a concern from a visit. */
    public const CARE_LEADS = [R::ADMINISTRATOR, R::MANAGER, R::OPERATIONS_MANAGEMENT];

    /** Signing a medical history off as reviewed, and removing an entry someone else recorded. */
    public const CLINICAL_LEADS = [R::ADMINISTRATOR, R::MANAGER, R::OPERATIONS_MANAGEMENT, R::NURSE_SENIOR_CARER];
}
