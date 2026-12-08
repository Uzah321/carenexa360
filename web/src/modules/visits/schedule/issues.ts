import type { Visit } from "../../../lib/types";
import { timeToMinutes } from "./time";

/**
 * Problems on the rota worth a coordinator's attention. Errors mean a client
 * may go without care (a carer in two places at once, a call missed, an
 * unfilled call already due); warnings are things to check (running late,
 * still checked in long after the call should have ended, a carer without a
 * skill the call asks for).
 */
export type IssueLevel = "error" | "warning";

export interface VisitIssue {
  visitId: number;
  level: IssueLevel;
  title: string;
  detail: string;
}

/** A carer not checked in this long after the start counts as running late. */
export const LATE_AFTER_MINUTES = 15;

function who(visit: Visit): string {
  return visit.service_user_name ?? "Client";
}

function when(visit: Visit): string {
  return `${visit.start_time}–${visit.end_time}`;
}

export function findIssues(
  visits: Visit[],
  skillsByCarer: Map<number, string[]>,
  today: string,
  nowMinutes: number,
): { list: VisitIssue[]; byVisit: Map<number, VisitIssue[]>; errors: number; warnings: number } {
  const list: VisitIssue[] = [];
  const active = visits.filter((v) => v.status !== "cancelled");

  // Double-booked: one carer, two calls that overlap on the same day.
  const byCarerDay = new Map<string, Visit[]>();
  for (const visit of active) {
    if (visit.carer_id === null) continue;
    const key = `${visit.carer_id}|${visit.visit_date}`;
    byCarerDay.set(key, [...(byCarerDay.get(key) ?? []), visit]);
  }
  for (const group of byCarerDay.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));
    const clashes = new Map<number, Visit[]>();
    for (let i = 0; i < sorted.length; i++) {
      const endI = timeToMinutes(sorted[i].end_time);
      for (let j = i + 1; j < sorted.length && timeToMinutes(sorted[j].start_time) < endI; j++) {
        clashes.set(sorted[i].id, [...(clashes.get(sorted[i].id) ?? []), sorted[j]]);
        clashes.set(sorted[j].id, [...(clashes.get(sorted[j].id) ?? []), sorted[i]]);
      }
    }
    for (const visit of sorted) {
      const others = clashes.get(visit.id);
      if (!others) continue;
      list.push({
        visitId: visit.id,
        level: "error",
        title: "Double-booked",
        detail: `${visit.carer_name ?? "This carer"} has ${who(visit)} ${when(visit)} and ${others
          .map((o) => `${who(o)} ${when(o)}`)
          .join(", ")}`,
      });
    }
  }

  for (const visit of active) {
    const start = timeToMinutes(visit.start_time);
    const end = timeToMinutes(visit.end_time);
    const isPast = visit.visit_date < today;
    const isToday = visit.visit_date === today;

    if (visit.status === "missed") {
      list.push({
        visitId: visit.id,
        level: "error",
        title: "Missed",
        detail: `${who(visit)} ${when(visit)}${visit.carer_name ? ` with ${visit.carer_name}` : ""}`,
      });
      continue;
    }

    if (visit.status === "scheduled") {
      if (visit.carer_id === null && (isPast || (isToday && nowMinutes >= start))) {
        list.push({
          visitId: visit.id,
          level: "error",
          title: "No carer and already due",
          detail: `${who(visit)} ${when(visit)} has nobody assigned`,
        });
      } else if (visit.carer_id !== null && (isPast || (isToday && nowMinutes >= start + LATE_AFTER_MINUTES))) {
        list.push({
          visitId: visit.id,
          level: "warning",
          title: isPast ? "Never checked in" : "Running late",
          detail: isPast
            ? `${visit.carer_name ?? "The carer"} didn't check in to ${who(visit)} ${when(visit)}`
            : `${visit.carer_name ?? "The carer"} was due at ${who(visit)} at ${visit.start_time} — not checked in ${nowMinutes - start} min later`,
        });
      }
    }

    if (visit.status === "in_progress" && (isPast || (isToday && nowMinutes >= end + LATE_AFTER_MINUTES))) {
      list.push({
        visitId: visit.id,
        level: "warning",
        title: "Still checked in",
        detail: `${visit.carer_name ?? "The carer"} hasn't checked out of ${who(visit)} (due to finish at ${visit.end_time})`,
      });
    }

    if (visit.carer_id !== null && visit.required_skills.length > 0) {
      const skills = skillsByCarer.get(visit.carer_id);
      const missing = skills ? visit.required_skills.filter((s) => !skills.includes(s)) : [];
      if (missing.length > 0) {
        list.push({
          visitId: visit.id,
          level: "warning",
          title: "Missing a required skill",
          detail: `${visit.carer_name ?? "The carer"} on ${who(visit)} ${when(visit)} doesn't have: ${missing.join(", ")}`,
        });
      }
    }
  }

  const order = new Map(visits.map((v) => [v.id, `${v.visit_date} ${v.start_time}`]));
  list.sort(
    (a, b) =>
      (a.level === b.level ? 0 : a.level === "error" ? -1 : 1) ||
      (order.get(a.visitId) ?? "").localeCompare(order.get(b.visitId) ?? ""),
  );

  const byVisit = new Map<number, VisitIssue[]>();
  for (const issue of list) byVisit.set(issue.visitId, [...(byVisit.get(issue.visitId) ?? []), issue]);

  return {
    list,
    byVisit,
    errors: list.filter((i) => i.level === "error").length,
    warnings: list.filter((i) => i.level === "warning").length,
  };
}
