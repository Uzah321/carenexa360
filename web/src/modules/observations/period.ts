import { addDays, addMonths } from "../../lib/dates";
import { formatDate, getTenantPreferences } from "../../lib/preferences";

export type ObservationPeriod = "day" | "week" | "month";

export interface PeriodRange {
  from: string;
  to: string;
  label: string;
}

/** Weeks run Monday to Sunday. */
function mondayOf(iso: string): string {
  const day = new Date(`${iso}T00:00:00`).getDay(); // 0 = Sunday
  return addDays(iso, day === 0 ? -6 : 1 - day);
}

function monthName(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(getTenantPreferences().locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 1)),
  );
}

/** The day, week or month containing `anchor`, as dates and a heading. */
export function periodRange(period: ObservationPeriod, anchor: string): PeriodRange {
  if (period === "day") {
    return { from: anchor, to: anchor, label: formatDate(anchor) };
  }
  if (period === "week") {
    const from = mondayOf(anchor);
    const to = addDays(from, 6);
    return { from, to, label: `${formatDate(from)} – ${formatDate(to)}` };
  }
  const from = `${anchor.slice(0, 8)}01`;
  const to = addDays(addMonths(from, 1), -1);
  return { from, to, label: monthName(from) };
}

/** The same kind of period, one step earlier (-1) or later (1). */
export function shiftPeriod(period: ObservationPeriod, anchor: string, step: -1 | 1): string {
  if (period === "day") return addDays(anchor, step);
  if (period === "week") return addDays(anchor, 7 * step);
  return addMonths(`${anchor.slice(0, 8)}01`, step);
}
