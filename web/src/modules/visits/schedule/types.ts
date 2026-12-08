import type { Visit } from "../../../lib/types";
import type { RescheduleVisitInput } from "../api";

/** One line of the roster: a carer and their calls, or a client and theirs. */
export interface ScheduleRow {
  /** "carer:12" (a user id) or "client:5" (a service user id). */
  key: string;
  kind: "carer" | "client";
  id: number;
  name: string;
  /** What "Name (A–Z)" sorts on: clients go by surname. Defaults to the name. */
  sortKey?: string;
  /** Visits on screen for this row, in the dates shown. */
  visits: Visit[];
  /** Booked time in the dates shown, cancelled calls excluded. */
  minutes: number;
  /** A client with nothing booked. */
  uncovered?: boolean;
  /** A carer checked in right now (Live Map). */
  checkedIn?: boolean;
  /** Small print under the name: a carer who isn't in the staff directory, say. */
  note?: string;
}

/** A carer who can be dragged onto a client's row or visit, with how many calls they hold. */
export interface CarerChip {
  user_id: number;
  name: string;
  load: number;
  checkedIn: boolean;
}

export interface CarerRef {
  user_id: number;
  name: string;
}

export type RescheduleHandler = (input: RescheduleVisitInput, failMessage: string) => void;
export type OpenMenuHandler = (visit: Visit, x: number, y: number) => void;
