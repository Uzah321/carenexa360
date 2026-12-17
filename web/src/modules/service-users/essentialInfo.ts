import type { ServiceUser, ServiceUserContact } from "../../lib/types";

/**
 * Shared by the Overview tab, the profile header and the printable "My
 * Essential Information" profile, so the three always say the same thing.
 */

/** Offered when recording immediate risks; anything else can be typed in. */
export const IMMEDIATE_RISK_SUGGESTIONS = [
  "Behaviour",
  "Being Exploited",
  "Capacity and Consent",
  "Choking",
  "Falls",
  "Fire Risk",
  "Hypoglycaemia / Hyperglycaemia",
  "Infection Prevention",
  "Known To Be Abusive",
  "Lone Working",
  "Medication",
  "Moving and Handling",
  "Risk From Specified Others",
  "Self Harm / Suicide",
  "Sexual Harm to Staff",
  "Skin Integrity",
  "Threats to Others",
];

export const REFER_TO_EMAR = "Please refer to my medication list/eMAR";

export function fullName(serviceUser: Pick<ServiceUser, "first_name" | "last_name">): string {
  return `${serviceUser.first_name} ${serviceUser.last_name}`.trim();
}

export function initials(serviceUser: Pick<ServiceUser, "first_name" | "last_name">): string {
  return `${serviceUser.first_name[0] ?? ""}${serviceUser.last_name[0] ?? ""}`.toUpperCase();
}

export type DnarState = "in_place" | "not_in_place" | "not_confirmed" | "not_recorded";

/** DNAR (DNACPR) as the profile shows it: in place, not in place, still to be confirmed, or never recorded. */
export function dnarState(serviceUser: Pick<ServiceUser, "resuscitation_status">): DnarState {
  if (serviceUser.resuscitation_status === "dnacpr") return "in_place";
  if (serviceUser.resuscitation_status === "for_resuscitation") return "not_in_place";
  if (serviceUser.resuscitation_status === "not_confirmed") return "not_confirmed";
  return "not_recorded";
}

export const DNAR_LABEL: Record<DnarState, string> = {
  in_place: "DNAR in place",
  not_in_place: "No DNAR — for resuscitation",
  not_confirmed: "DNAR not yet confirmed",
  not_recorded: "DNAR not recorded",
};

/** Conditions and diagnoses, as the medical history keeps them. */
export function conditionsOf(serviceUser: Pick<ServiceUser, "medical_conditions" | "diagnoses">): string[] {
  const all = [...(serviceUser.medical_conditions ?? []), ...(serviceUser.diagnoses ?? [])];
  const seen = new Set<string>();
  return all.filter((name) => {
    const key = name.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function allergySummary(serviceUser: Pick<ServiceUser, "allergies" | "no_known_allergies">): string {
  if ((serviceUser.allergies ?? []).length > 0) return serviceUser.allergies.join(", ");
  return serviceUser.no_known_allergies ? "No known allergies" : "Not recorded";
}

/** Age in whole years on today's date, or null without a date of birth. */
export function ageFrom(dateOfBirth: string | null): number | null {
  if (!dateOfBirth) return null;
  const dob = new Date(`${dateOfBirth}T00:00:00`);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const beforeBirthday =
    today.getMonth() < dob.getMonth() || (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/** Who to call in an emergency: anyone marked so, plus emergency contacts and next of kin by type. */
export function emergencyContacts(contacts: ServiceUserContact[]): ServiceUserContact[] {
  return contacts.filter((c) => c.is_emergency_contact || c.type === "emergency_contact" || c.type === "next_of_kin");
}

export function contactsOfType(contacts: ServiceUserContact[], type: ServiceUserContact["type"]): ServiceUserContact[] {
  return contacts.filter((c) => c.type === type);
}

/** "020 7946 0018 · 07700 900123" — whichever numbers there are. */
export function contactNumbers(contact: Pick<ServiceUserContact, "phone" | "mobile">): string {
  return [contact.phone, contact.mobile].filter(Boolean).join(" · ");
}

export function carersPerVisitText(serviceUser: Pick<ServiceUser, "carers_per_visit" | "carers_per_visit_notes">): string | null {
  const count = serviceUser.carers_per_visit
    ? `${serviceUser.carers_per_visit} carer${serviceUser.carers_per_visit === 1 ? "" : "s"} per visit`
    : null;
  const text = [count, serviceUser.carers_per_visit_notes].filter(Boolean).join(". ");
  return text || null;
}
