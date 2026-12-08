import { useMemo, type CSSProperties } from "react";
import type { Visit } from "../../../lib/types";
import { assignLanes } from "./lanes";

/** Space above and below the cards in a row. */
export const ROW_PAD = 6;
/** A card with room for two lines: the name, then times and marks. */
export const CARD_HEIGHT = 44;
/** The smallest a card gets when overlapping calls share a carer's row. */
export const MIN_SHARED_CARD = 26;
/** Unassigned visits stack in fixed lanes of this height. */
export const STACK_CARD = 28;
export const HEADER_HEIGHT = 40;
export const NAME_WIDTH = 208;
export const NAME_WIDTH_NARROW = 148;

/** Height of a row's timeline area for a given number of overlapping lanes. */
export function rowHeight(layout: "fill" | "stack", lanes: number): number {
  if (layout === "stack") return Math.max(1, lanes) * (STACK_CARD + 2) + ROW_PAD * 2;
  const inner = lanes <= 1 ? CARD_HEIGHT : Math.max(CARD_HEIGHT, lanes * MIN_SHARED_CARD);
  return inner + ROW_PAD * 2;
}

/**
 * Hour and half-hour gridlines drawn as a background, not one element per
 * line: with a hundred carers that is thousands of fewer nodes to lay out.
 */
export function gridBackground(pxPerMinute: number): CSSProperties {
  return {
    backgroundImage:
      "linear-gradient(to right, var(--line) 1px, transparent 1px), linear-gradient(to right, color-mix(in oklch, var(--line) 45%, transparent) 1px, transparent 1px)",
    backgroundSize: `${60 * pxPerMinute}px 100%, ${30 * pxPerMinute}px 100%`,
  };
}

/** Lanes for a row's overlapping calls, and the height the row needs for them. */
export function useLaneLayout(visits: Visit[], layout: "fill" | "stack") {
  return useMemo(() => {
    const { lanes, maxLanes } = assignLanes(visits);
    return { lanes, height: rowHeight(layout, maxLanes) };
  }, [visits, layout]);
}
