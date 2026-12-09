import { MapPin } from "lucide-react";
import { memo, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import type { Visit } from "../../../lib/types";
import type { VisitIssue } from "./issues";
import { CARD_HEIGHT, MIN_SHARED_CARD, ROW_PAD, STACK_CARD, gridBackground, useLaneLayout } from "./layout";
import { cardTone, type ColourBy } from "./styles";
import { SNAP_MINUTES, formatDuration, minutesToTime, timeToMinutes } from "./time";
import type { ScheduleRow } from "./types";
import { VisitCard } from "./VisitCard";

/** A visit being dragged, drawn where it would land. */
export interface Ghost {
  visit: Visit;
  start: number;
  end: number;
  /** The carer it would land with already has a call then. */
  conflict: boolean;
}

export interface CardHandlers {
  onPointerDown: (event: PointerEvent<HTMLElement>, visit: Visit, mode: "move" | "resize") => void;
  onKeyboardOpen: (visit: Visit, element: HTMLElement) => void;
  onContextMenu: (visit: Visit, x: number, y: number) => void;
}

interface LaneProps {
  rowKey: string;
  /** "carer": a visit dropped here goes to this carer; "unassigned": it's taken off its carer; "client": a client's row. */
  dropKind: "carer" | "unassigned" | "client";
  serviceUserId?: number;
  layout: "fill" | "stack";
  visits: Visit[];
  pxPerMinute: number;
  timelineWidth: number;
  labelBy: "client" | "carer";
  colourBy: ColourBy;
  issuesByVisit: Map<number, VisitIssue[]>;
  highlightVisitId: number | null;
  draggingVisitId: number | null;
  carerDragActive: boolean;
  ghost: Ghost | null;
  handlers: CardHandlers;
  /** Clicking empty time: book something there. */
  onEmptyClick?: (rowKey: string, minutes: number) => void;
  emptyClickHint?: string;
}

/** A row's timeline: gridlines, cards laid out in lanes, and the drag preview. */
export const RowLane = memo(function RowLane({
  rowKey,
  dropKind,
  serviceUserId,
  layout,
  visits,
  pxPerMinute,
  timelineWidth,
  labelBy,
  colourBy,
  issuesByVisit,
  highlightVisitId,
  draggingVisitId,
  carerDragActive,
  ghost,
  handlers,
  onEmptyClick,
  emptyClickHint,
  height,
  lanes,
}: LaneProps & ReturnType<typeof useLaneLayout>) {
  const inner = height - ROW_PAD * 2;

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    if (!onEmptyClick || (event.target as HTMLElement).closest("[data-visit-id]")) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const minutes = Math.floor((event.clientX - rect.left) / pxPerMinute / SNAP_MINUTES) * SNAP_MINUTES;
    onEmptyClick(rowKey, Math.max(0, Math.min(23 * 60, minutes)));
  }

  return (
    <div
      className={`relative shrink-0 ${onEmptyClick ? "cursor-cell" : ""}`}
      data-row-key={rowKey}
      data-drop-kind={dropKind}
      {...(serviceUserId ? { "data-service-user-id": serviceUserId } : {})}
      title={emptyClickHint}
      onClick={handleClick}
      style={{ width: timelineWidth, height, ...gridBackground(pxPerMinute) }}
    >
      {visits.map((visit) => {
        const lane = lanes.get(visit.id) ?? { index: 0, count: 1 };
        const start = timeToMinutes(visit.start_time);
        const end = timeToMinutes(visit.end_time);
        let top: number;
        let cardHeight: number;
        if (layout === "stack") {
          top = ROW_PAD + lane.index * (STACK_CARD + 2);
          cardHeight = STACK_CARD;
        } else {
          const share = lane.count > 1 ? inner / lane.count : inner;
          top = ROW_PAD + lane.index * share;
          cardHeight = Math.max(MIN_SHARED_CARD - 2, share - (lane.count > 1 ? 2 : 0));
        }
        const label =
          labelBy === "client" ? (visit.service_user_name ?? "—") : (visit.carer_name ?? "Unassigned");
        return (
          <VisitCard
            key={visit.id}
            visit={visit}
            label={label}
            vacant={labelBy === "carer" && visit.carer_id === null}
            tone={cardTone(visit, colourBy)}
            issues={issuesByVisit.get(visit.id)}
            twoLines={cardHeight >= CARD_HEIGHT - 6}
            highlighted={highlightVisitId === visit.id}
            isDragOrigin={draggingVisitId === visit.id}
            isDropHint={carerDragActive}
            onPointerDown={handlers.onPointerDown}
            onKeyboardOpen={handlers.onKeyboardOpen}
            onContextMenu={handlers.onContextMenu}
            style={{
              left: start * pxPerMinute + 1,
              width: Math.max(18, (end - start) * pxPerMinute - 2),
              top,
              height: cardHeight,
            }}
          />
        );
      })}

      {ghost && (
        <div
          className={`pointer-events-none absolute z-20 flex items-center overflow-hidden rounded-lg border-2 border-dashed px-2 text-xs font-semibold shadow-lg ${
            ghost.conflict ? "border-coral bg-coraltint text-coral" : "border-teal bg-white/95 text-ink"
          }`}
          style={{
            left: ghost.start * pxPerMinute + 1,
            width: Math.max(18, (ghost.end - ghost.start) * pxPerMinute - 2),
            top: ROW_PAD,
            height: layout === "stack" ? STACK_CARD : inner,
          }}
        >
          <span className="truncate">
            {minutesToTime(ghost.start)}–{minutesToTime(ghost.end)}
            {ghost.conflict ? " · clashes" : ""}
          </span>
        </div>
      )}
    </div>
  );
});

/** The name column of a carer's or client's row. */
function RowHeader({
  row,
  height,
  nameWidth,
  canViewLiveMap,
  onCarerLocation,
}: {
  row: ScheduleRow;
  height: number;
  nameWidth: number;
  canViewLiveMap: boolean;
  onCarerLocation: (userId: number) => void;
}) {
  const visitCount = row.visits.filter((v) => v.status !== "cancelled").length;
  const live = row.kind === "carer" && row.checkedIn && canViewLiveMap;
  let name: ReactNode = <span className="truncate">{row.name}</span>;
  if (live) {
    name = (
      <button
        type="button"
        onClick={() => onCarerLocation(row.id)}
        title={`${row.name} is checked in — see where they are on the Live Map`}
        className="-ml-1 flex min-w-0 items-center gap-1.5 rounded-full py-0.5 pl-1 pr-2 transition-colors duration-150 hover:bg-limetint"
      >
        <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-lime" aria-hidden />
        <span className="truncate">{row.name}</span>
        <MapPin className="h-3 w-3 shrink-0 text-lime" aria-hidden />
      </button>
    );
  }

  return (
    <div
      className={`sticky left-0 z-20 flex shrink-0 flex-col justify-center border-r border-line px-3 ${
        row.uncovered ? "bg-coraltint/40" : "bg-white"
      }`}
      style={{ width: nameWidth, height }}
    >
      <div className="flex min-w-0 items-center text-sm font-medium text-ink">{name}</div>
      <div className="mt-1 flex min-w-0 items-center gap-1.5">
        <span
          className="shrink-0 rounded-full bg-paper px-2 py-0.5 text-[11px] font-semibold tabular-nums text-ink ring-1 ring-line"
          title="Booked time, cancelled visits not counted"
        >
          {formatDuration(row.minutes)}
        </span>
        {row.uncovered ? (
          <span className="truncate rounded-full bg-coraltint px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-coral">
            No care booked
          </span>
        ) : (
          <span className="truncate text-[11px] text-inksoft">
            {row.note ?? `${visitCount} visit${visitCount === 1 ? "" : "s"}`}
          </span>
        )}
      </div>
    </div>
  );
}

interface TimelineRowProps extends Omit<LaneProps, "rowKey" | "dropKind" | "serviceUserId" | "layout" | "visits" | "labelBy"> {
  row: ScheduleRow;
  nameWidth: number;
  canViewLiveMap: boolean;
  onCarerLocation: (userId: number) => void;
}

/** One carer's (or client's) line on the day view: name and booked hours, then their calls. */
export const TimelineRow = memo(function TimelineRow({
  row,
  nameWidth,
  canViewLiveMap,
  onCarerLocation,
  ...laneProps
}: TimelineRowProps) {
  const layout = useLaneLayout(row.visits, "fill");
  const height = Math.max(layout.height, 56);
  return (
    <div className="flex border-b border-line">
      <RowHeader
        row={row}
        height={height}
        nameWidth={nameWidth}
        canViewLiveMap={canViewLiveMap}
        onCarerLocation={onCarerLocation}
      />
      <RowLane
        {...laneProps}
        {...layout}
        height={height}
        rowKey={row.key}
        dropKind={row.kind}
        serviceUserId={row.kind === "client" ? row.id : undefined}
        layout="fill"
        visits={row.visits}
        labelBy={row.kind === "carer" ? "client" : "carer"}
      />
    </div>
  );
});
