import type { ServiceUser } from "../../lib/types";

/**
 * The Care Pathway: a client's care and support needs. Every part is
 * mandatory, when a client is added and whenever their record is saved.
 * The API enforces the same (ServiceUser::CARE_PATHWAY_FIELDS).
 */
export const CARE_PATHWAY_FIELDS = [
  { field: "communication_needs", label: "Communication", placeholder: "e.g. I can communicate my needs." },
  { field: "sensory_cognition_needs", label: "Sensory needs and cognition", placeholder: "Sight, hearing, memory, alertness…" },
  { field: "personal_care_needs", label: "Toileting and personal hygiene", placeholder: "Continence aids, support with washing…" },
  { field: "dietary_needs", label: "Nutrition and hydration", placeholder: "What help is needed to eat and drink, diet…" },
  { field: "mobility_notes", label: "Mobility and transfers", placeholder: "Aids used, transfers, falls history…" },
] as const;

export type CarePathwayField = (typeof CARE_PATHWAY_FIELDS)[number]["field"];
export type CarePathwayValues = Record<CarePathwayField, string>;

export function carePathwayFrom(serviceUser?: ServiceUser | null): CarePathwayValues {
  return Object.fromEntries(CARE_PATHWAY_FIELDS.map(({ field }) => [field, serviceUser?.[field] ?? ""])) as CarePathwayValues;
}

/** A message for each part still blank, keyed by field. Empty when it's complete. */
export function carePathwayErrors(values: Pick<CarePathwayValues, CarePathwayField>): Record<string, string> {
  return Object.fromEntries(
    CARE_PATHWAY_FIELDS.filter(({ field }) => !values[field].trim()).map(({ field, label }) => [
      field,
      `${label} is required. If they need no support with this, say so.`,
    ]),
  );
}

export function isCarePathwayComplete(serviceUser: ServiceUser): boolean {
  return Object.keys(carePathwayErrors(carePathwayFrom(serviceUser))).length === 0;
}

/** "Complete the Care Pathway before saving: Communication, Mobility and transfers." */
export function carePathwaySummary(errors: Record<string, string>): string | null {
  const missing = CARE_PATHWAY_FIELDS.filter(({ field }) => errors[field]).map(({ label }) => label);
  return missing.length > 0 ? `Complete the Care Pathway before saving: ${missing.join(", ")}.` : null;
}
