// Roles, and which roles reach which part of the app. Mirrors
// App\Modules\Identity\Support\DefaultRoles and RoleAccess on the API — keep
// the two in step. The API checks every request; these lists only decide
// what the UI shows (nav items, pages, buttons).

export const ADMINISTRATOR = "Administrator";
export const MANAGER = "Manager";
export const PRIVACY_OFFICER = "Privacy Officer";
export const OPERATIONS_MANAGEMENT = "Operations Management";
export const STAFF_ALLOCATION = "Staff Allocation";
export const NURSE_SENIOR_CARER = "Nurse / Senior Carer";
export const CARER_DOMESTIC = "Carer / Domestic";

/** A relative's family-portal login — never a staff role. */
export const FAMILY_MEMBER = "Family Member";
export const FAMILY_MEMBER_SUMMARY =
  "A relative's login. Sees only the family portal, for the clients you choose. Can't be combined with staff roles.";

/** Platform-level, not a tenant role: only the platform super admin carries it. */
export const PLATFORM_ADMIN_ROLES = ["Platform Super Admin"] as const;

/** Roles a staff account can be given, highest access first. A person can hold several. */
export const ASSIGNABLE_ROLES = [
  ADMINISTRATOR,
  MANAGER,
  PRIVACY_OFFICER,
  OPERATIONS_MANAGEMENT,
  STAFF_ALLOCATION,
  NURSE_SENIOR_CARER,
  CARER_DOMESTIC,
] as const;
export type StaffRole = (typeof ASSIGNABLE_ROLES)[number];

/** What someone without ACCESS.ADMINISTRATION can give when adding staff. */
export const FRONT_LINE_ROLES: readonly StaffRole[] = [NURSE_SENIOR_CARER, CARER_DOMESTIC];

/** One line on what each role is for, shown in the role pickers. */
export const ROLE_SUMMARIES: Record<StaffRole, string> = {
  [ADMINISTRATOR]: "Everything, including settings, locations and who has which role.",
  [MANAGER]: "Clients, scheduling, staff, leave, training, finance, audits and reports.",
  [PRIVACY_OFFICER]: "Client records and the audit log of who did what.",
  [OPERATIONS_MANAGEMENT]: "Clients, scheduling, staff records, compliance, safeguarding and reports. No finance.",
  [STAFF_ALLOCATION]: "Clients, scheduling, reports and finance.",
  [NURSE_SENIOR_CARER]: "Clients, scheduling, the staff list, incidents and reports.",
  [CARER_DOMESTIC]: "Their own visits, reporting incidents, and their own leave and training.",
};

const A = ADMINISTRATOR;
const M = MANAGER;
const P = PRIVACY_OFFICER;
const O = OPERATIONS_MANAGEMENT;
const S = STAFF_ALLOCATION;
const N = NURSE_SENIOR_CARER;

export const ACCESS = {
  /** Clients' records: profile, care plans, assessments, notes, medication, documents. */
  SERVICE_USERS: [A, M, P, O, S, N],
  /** Schedule, Visits and Rostering pages; creating, moving and cancelling visits. */
  SCHEDULING: [A, M, O, S, N],
  /** Operations Dashboard, Today and the Live Map. */
  OPERATIONS_DASHBOARD: [A, M, O, S, N],
  /** Billing, payroll, and any figure with money in it. */
  FINANCE: [A, M, S],
  /** The Staff page. */
  STAFF_DIRECTORY: [A, M, O, N],
  /** Adding staff and editing their records, pay and employment documents. */
  STAFF_RECORDS: [A, M, O],
  /** Everyone's leave, and approving it. */
  LEAVE_MANAGEMENT: [A, M],
  /** Courses, and everyone's training records. */
  TRAINING_MANAGEMENT: [A, M],
  /** The Compliance page. */
  RECRUITMENT_COMPLIANCE: [A, M, O],
  /** The Reports page. */
  REPORTS: [A, M, O, S, N],
  /** Vaccination records report. */
  VACCINATION_RECORDS: [A, M],
  /** Every incident, and reviewing and closing them. Anyone can report one. */
  INCIDENT_MANAGEMENT: [A, M, O, S, N],
  /** Posting and pinning announcements. Everyone can read them. */
  MESSAGES: [A, M, O, S, N],
  /** Complaints and spot checks. */
  AUDIT_MANAGEMENT: [A, M],
  /** The Audit Log (the Privacy Officer's privacy dashboard). */
  AUDIT_LOG: [A, M, P],
  /** Safeguarding cases. */
  SAFEGUARDING: [A, M, O],
  // System Settings sections.
  COMPANY_DETAILS: [A, M, O, S],
  GENERAL_SETTINGS: [A],
  LOCATIONS: [A],
  DATA_MAINTENANCE: [A],
  ASSESSMENT_CHECKLIST: [A, M, O],
  REFERENCE_DATA: [A, M, O, S],
  CARE_PATHWAY: [A, M],
  /** Anyone who can open at least one System Settings section. */
  SETTINGS: [A, M, O, S],
  /** User Roles & Permissions, any role, and deactivating or deleting accounts and clients. */
  ADMINISTRATION: [A],
  /** Deleting someone else's care note. */
  CARE_LEADS: [A, M, O],
  /** Signing a medical history off, and removing an entry someone else recorded. */
  CLINICAL_LEADS: [A, M, O, N],
} as const satisfies Record<string, readonly StaffRole[]>;

/**
 * Roles that go out on care visits — who gets a row on the schedule and can
 * be offered a visit. Suggestions only: a visit already given to someone
 * else still shows, so nothing is ever hidden.
 */
export const VISIT_DELIVERY_ROLES: readonly StaffRole[] = [CARER_DOMESTIC, NURSE_SENIOR_CARER, STAFF_ALLOCATION, OPERATIONS_MANAGEMENT, MANAGER];

export function deliversVisits(roles: readonly string[]): boolean {
  return roles.some((role) => (VISIT_DELIVERY_ROLES as readonly string[]).includes(role));
}

/** Roles in the order above, highest access first; anything unknown goes last. */
export function sortRoles(roles: readonly string[]): string[] {
  const rank = (role: string) => {
    const i = (ASSIGNABLE_ROLES as readonly string[]).indexOf(role);
    return i === -1 ? ASSIGNABLE_ROLES.length : i;
  };
  return [...roles].sort((a, b) => rank(a) - rank(b));
}
