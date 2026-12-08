import type { VisitStatus } from "../../lib/types";
import type { FamilyObservation } from "./types";

/** "missed_visit" → "Missed visit". */
export const label = (value: string | null | undefined) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1).replaceAll("_", " ") : "—";

export const VISIT_STATUS_TONE: Record<VisitStatus, "success" | "warning" | "danger" | "neutral" | "info"> = {
  scheduled: "info",
  in_progress: "warning",
  completed: "success",
  missed: "danger",
  cancelled: "neutral",
};

/** Words a relative would use, not the scheduler's. */
export const VISIT_STATUS_LABEL: Record<VisitStatus, string> = {
  scheduled: "Planned",
  in_progress: "Carer is there now",
  completed: "Completed",
  missed: "Missed",
  cancelled: "Cancelled",
};

/** The newest reading of each kind, newest kind first. */
export function latestReadings(observations: FamilyObservation[]): FamilyObservation[] {
  const seen = new Set<string>();
  return observations.filter((observation) => {
    if (seen.has(observation.type)) return false;
    seen.add(observation.type);
    return true;
  });
}
