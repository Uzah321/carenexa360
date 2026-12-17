import type { Visit, VisitStatus } from "../../../lib/types";
import { timeBandFor, type TimeBand } from "../timeBands";

export type ColourBy = "time" | "status";

/** Fill, text, outline and the solid accent bar down a card's left edge. */
export interface CardTone {
  bg: string;
  text: string;
  border: string;
  accent: string;
}

export const STATUS_TONE: Record<VisitStatus, CardTone> = {
  scheduled: { bg: "bg-skytint", text: "text-ink", border: "border-sky/40", accent: "bg-sky" },
  in_progress: { bg: "bg-ambertint", text: "text-ink", border: "border-amber/50", accent: "bg-amber" },
  completed: { bg: "bg-limetint", text: "text-ink", border: "border-lime/50", accent: "bg-lime" },
  missed: { bg: "bg-coraltint", text: "text-ink", border: "border-coral/50", accent: "bg-coral" },
  cancelled: { bg: "bg-paper", text: "text-inksoft", border: "border-line", accent: "bg-inksoft/40" },
};

/** The same statuses as badges, outside the calendar. */
export const VISIT_BADGE_TONE: Record<VisitStatus, "success" | "warning" | "neutral" | "danger" | "info"> = {
  scheduled: "info",
  in_progress: "warning",
  completed: "success",
  missed: "danger",
  cancelled: "neutral",
};

export const BAND_TONE: Record<TimeBand, CardTone> = {
  morning: { bg: "bg-ambertint", text: "text-ink", border: "border-amber/50", accent: "bg-amber" },
  lunch: { bg: "bg-limetint", text: "text-ink", border: "border-lime/50", accent: "bg-lime" },
  tea: { bg: "bg-skytint", text: "text-ink", border: "border-sky/40", accent: "bg-sky" },
  evening: { bg: "bg-plumtint", text: "text-ink", border: "border-plum/40", accent: "bg-plum" },
};

/** A cancelled call always reads as cancelled, whichever colouring is chosen. */
export function cardTone(visit: Visit, colourBy: ColourBy): CardTone {
  if (visit.status === "cancelled") return STATUS_TONE.cancelled;
  return colourBy === "status" ? STATUS_TONE[visit.status] : BAND_TONE[timeBandFor(visit.start_time)];
}

/** The schedule's toolbar buttons: compact, bordered, one height throughout. */
export const TOOLBAR_BUTTON =
  "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-white px-3 text-sm font-medium text-ink shadow-sm transition-colors duration-150 hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal disabled:cursor-not-allowed disabled:opacity-50";

export const STATUS_LABEL: Record<VisitStatus, string> = {
  scheduled: "Scheduled",
  in_progress: "In progress",
  completed: "Completed",
  missed: "Missed",
  cancelled: "Cancelled",
};
