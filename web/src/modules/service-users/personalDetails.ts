import type { ServiceUser } from "../../lib/types";
import type { ServiceUserInput } from "./api";

/** Who the client is: the same fields when adding, editing, and on their Overview. */
const PERSONAL_FIELDS = [
  "first_name",
  "last_name",
  "preferred_name",
  "date_of_birth",
  "gender",
  "pronouns",
  "nhs_number",
  "ethnicity",
  "language",
  "interpreter_needs",
  "religious_background",
  "phone",
  "email",
  "living_arrangements",
  "funding_source",
] as const;

export type PersonalDetails = Record<(typeof PERSONAL_FIELDS)[number], string>;

export function personalDetailsFrom(serviceUser?: ServiceUser | null): PersonalDetails {
  return Object.fromEntries(PERSONAL_FIELDS.map((field) => [field, serviceUser?.[field] ?? ""])) as PersonalDetails;
}

export function personalDetailsInput(details: PersonalDetails): Partial<ServiceUserInput> & Pick<ServiceUserInput, "first_name" | "last_name"> {
  const blanksAsNull = Object.fromEntries(PERSONAL_FIELDS.map((field) => [field, details[field].trim() || null]));
  return { ...blanksAsNull, first_name: details.first_name.trim(), last_name: details.last_name.trim() };
}
