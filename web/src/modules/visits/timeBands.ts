import { tenantSettings } from "../../lib/preferences";

/**
 * Calls are colour-coded by the part of the day they start in, so morning,
 * lunch, tea and evening/bed calls are easy to tell apart on the rota. The
 * boundaries are organisation settings (Settings → Schedule colours).
 */
export type TimeBand = "morning" | "lunch" | "tea" | "evening";

export const TIME_BANDS: TimeBand[] = ["morning", "lunch", "tea", "evening"];

export const TIME_BAND_LABEL: Record<TimeBand, string> = {
  morning: "Morning",
  lunch: "Lunch",
  tea: "Tea",
  evening: "Evening / bed",
};

export const TIME_BAND_STYLE: Record<TimeBand, { bg: string; text: string; border: string; swatch: string }> = {
  morning: { bg: "bg-ambertint", text: "text-ink", border: "border-amber", swatch: "bg-amber" },
  lunch: { bg: "bg-limetint", text: "text-ink", border: "border-lime", swatch: "bg-lime" },
  tea: { bg: "bg-skytint", text: "text-ink", border: "border-sky", swatch: "bg-sky" },
  evening: { bg: "bg-plumtint", text: "text-ink", border: "border-plum", swatch: "bg-plum" },
};

function minutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** When each band runs, for legends: "before 11:00", "11:00–15:00", … */
export function timeBandRange(band: TimeBand): string {
  const s = tenantSettings();
  const lunch = (s.visit_band_lunch_from ?? "11:00").slice(0, 5);
  const tea = (s.visit_band_tea_from ?? "15:00").slice(0, 5);
  const evening = (s.visit_band_evening_from ?? "18:00").slice(0, 5);
  switch (band) {
    case "morning":
      return `before ${lunch}`;
    case "lunch":
      return `${lunch}–${tea}`;
    case "tea":
      return `${tea}–${evening}`;
    case "evening":
      return `from ${evening}`;
  }
}

/** The part of the day a call starting at `startTime` ("HH:MM") falls in. */
export function timeBandFor(startTime: string): TimeBand {
  const settings = tenantSettings();
  // Sorted, so boundaries saved out of order still give sensible bands.
  const boundaries = (
    [
      ["lunch", settings.visit_band_lunch_from ?? "11:00"],
      ["tea", settings.visit_band_tea_from ?? "15:00"],
      ["evening", settings.visit_band_evening_from ?? "18:00"],
    ] as [TimeBand, string][]
  ).sort((a, b) => minutes(a[1]) - minutes(b[1]));

  const start = minutes(startTime);
  let band: TimeBand = "morning";
  for (const [name, from] of boundaries) {
    if (start >= minutes(from)) band = name;
  }
  return band;
}
