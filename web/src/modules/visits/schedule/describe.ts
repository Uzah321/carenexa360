import type { Visit } from "../../../lib/types";
import { TIME_BAND_LABEL, timeBandFor } from "../timeBands";
import type { VisitIssue } from "./issues";
import { STATUS_LABEL } from "./styles";
import { formatDuration, visitMinutes } from "./time";

/** Everything about a call in one line of text, for the hover tooltip and screen readers. */
export function describeVisit(visit: Visit, issues?: VisitIssue[]): string {
  const required = visit.carers_required ?? 1;
  const allergies = visit.client_alerts?.allergies?.map((a) => a.name) ?? [];
  return [
    `${visit.service_user_name ?? "Client"} with ${visit.carer_name ?? "no carer assigned"}`,
    visit.title,
    `${visit.start_time}–${visit.end_time} (${formatDuration(visitMinutes(visit))})`,
    `${TIME_BAND_LABEL[timeBandFor(visit.start_time)]} call`,
    STATUS_LABEL[visit.status],
    required > 1 ? `double-up, place ${visit.slot ?? 1} of ${required}` : null,
    visit.location ? `at ${visit.location}` : null,
    visit.medication_tasks ? "medication" : null,
    allergies.length ? `allergies: ${allergies.join(", ")}` : null,
    visit.status === "cancelled" && visit.cancellation_reason ? `cancelled: ${visit.cancellation_reason}` : null,
    ...(issues ?? []).map((i) => `${i.title}: ${i.detail}`),
  ]
    .filter(Boolean)
    .join(" · ");
}
