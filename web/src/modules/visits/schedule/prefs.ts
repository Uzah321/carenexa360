import { useCallback, useState } from "react";
import type { ColourBy } from "./styles";

export type ScheduleMode = "day" | "week";
/** Rows are carers ("is anyone's round overloaded?") or clients ("is everyone's care covered?"). */
export type ScheduleView = "carer" | "client";
export type Zoom = "compact" | "standard" | "wide";

export const ZOOM_PX_PER_HOUR: Record<Zoom, number> = { compact: 110, standard: 190, wide: 280 };
export const ZOOM_LABEL: Record<Zoom, string> = { compact: "Compact", standard: "Standard", wide: "Wide" };

export interface ScheduleDisplay {
  mode: ScheduleMode;
  view: ScheduleView;
  colourBy: ColourBy;
  zoom: Zoom;
  showCancelled: boolean;
  /** Height of the unassigned-visits pane above the carers, in px. */
  unassignedHeight: number;
}

const KEY = "schedule.display";
/** Where "Colour by" lived before the other options joined it. */
const LEGACY_COLOUR_KEY = "schedule.colourBy";

const DEFAULTS: ScheduleDisplay = {
  mode: "day",
  view: "carer",
  colourBy: "time",
  zoom: "standard",
  showCancelled: true,
  unassignedHeight: 168,
};

function read(): ScheduleDisplay {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<ScheduleDisplay> | null;
    const legacyColour = window.localStorage.getItem(LEGACY_COLOUR_KEY) === "status" ? "status" : undefined;
    const merged = { ...DEFAULTS, ...(legacyColour ? { colourBy: legacyColour } : {}), ...(saved ?? {}) };
    return {
      mode: merged.mode === "week" ? "week" : "day",
      view: merged.view === "client" ? "client" : "carer",
      colourBy: merged.colourBy === "status" ? "status" : "time",
      zoom: merged.zoom in ZOOM_PX_PER_HOUR ? merged.zoom : DEFAULTS.zoom,
      showCancelled: merged.showCancelled !== false,
      unassignedHeight:
        typeof merged.unassignedHeight === "number" && merged.unassignedHeight > 0
          ? merged.unassignedHeight
          : DEFAULTS.unassignedHeight,
    };
  } catch {
    return DEFAULTS;
  }
}

/** The schedule's display choices, remembered per browser. */
export function useScheduleDisplay(): [ScheduleDisplay, (patch: Partial<ScheduleDisplay>) => void] {
  const [display, setDisplay] = useState<ScheduleDisplay>(read);
  const update = useCallback((patch: Partial<ScheduleDisplay>) => {
    setDisplay((current) => {
      const next = { ...current, ...patch };
      try {
        window.localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Storage unavailable (private mode): the choice just won't persist.
      }
      return next;
    });
  }, []);
  return [display, update];
}
