import { addDays, addMonths } from "../../lib/dates";

/** Monday first, as the days are shown. `value` is what the API takes (0 is Sunday). */
export const WEEKDAYS = [
  { value: 1, short: "Mon", long: "Monday" },
  { value: 2, short: "Tue", long: "Tuesday" },
  { value: 3, short: "Wed", long: "Wednesday" },
  { value: 4, short: "Thu", long: "Thursday" },
  { value: 5, short: "Fri", long: "Friday" },
  { value: 6, short: "Sat", long: "Saturday" },
  { value: 0, short: "Sun", long: "Sunday" },
] as const;

/** How far ahead repeating visits are booked when no end date is given. */
export const DEFAULT_WEEKS_AHEAD = 12;

/** Each visit is booked individually, and the API takes up to a year at a time. */
export function latestEndDate(start: string): string {
  return addMonths(start, 12);
}

/** The last date to book to: the one given, or twelve weeks of visits. */
export function bookedUntil(start: string, end: string): string {
  return end || addDays(start, DEFAULT_WEEKS_AHEAD * 7 - 1);
}

/** Every date from `start` to `until` that falls on one of the weekdays. */
export function occurrenceDates(start: string, until: string, weekdays: number[]): string[] {
  if (!start || !until || weekdays.length === 0) return [];
  const last = until < latestEndDate(start) ? until : latestEndDate(start);
  const dates: string[] = [];
  for (let date = start; date <= last; date = addDays(date, 1)) {
    if (weekdays.includes(new Date(`${date}T00:00:00`).getDay())) dates.push(date);
  }
  return dates;
}
