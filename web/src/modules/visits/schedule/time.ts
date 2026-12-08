import { addDays } from "../../../lib/dates";
import type { Visit } from "../../../lib/types";

export const MINUTES_PER_DAY = 24 * 60;
/** Dragging and resizing snap to quarter hours. */
export const SNAP_MINUTES = 15;

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(MINUTES_PER_DAY - 1, Math.round(minutes)));
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

export function snapMinutes(minutes: number): number {
  return Math.round(minutes / SNAP_MINUTES) * SNAP_MINUTES;
}

/** How long a visit is booked for, in minutes. */
export function visitMinutes(visit: Pick<Visit, "start_time" | "end_time">): number {
  return Math.max(0, timeToMinutes(visit.end_time) - timeToMinutes(visit.start_time));
}

/** "7h 30m", "45m", "0m". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** Booked time that counts towards someone's hours: everything except cancelled calls. */
export function bookedMinutes(visits: Visit[]): number {
  return visits.reduce((sum, v) => (v.status === "cancelled" ? sum : sum + visitMinutes(v)), 0);
}

function asDate(iso: string): Date {
  return new Date(`${iso}T00:00:00`);
}

/** The Monday of the week `iso` falls in. */
export function weekStart(iso: string): string {
  const dayOfWeek = (asDate(iso).getDay() + 6) % 7; // Monday = 0
  return addDays(iso, -dayOfWeek);
}

export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** "Wed, 2 Dec 2026". */
export function formatLongDate(iso: string): string {
  return asDate(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/** "30 Nov – 6 Dec 2026", or "1 – 7 Dec 2026" inside one month. */
export function formatWeekRange(from: string, to: string): string {
  const a = asDate(from);
  const b = asDate(to);
  const end = b.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return `${a.getDate()} – ${end}`;
  const start = a.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(a.getFullYear() !== b.getFullYear() ? { year: "numeric" } : {}),
  });
  return `${start} – ${end}`;
}

/** "Mon" and "30" for a week-view column heading. */
export function dayHeading(iso: string): { weekday: string; day: string } {
  const d = asDate(iso);
  return { weekday: d.toLocaleDateString("en-GB", { weekday: "short" }), day: String(d.getDate()) };
}
