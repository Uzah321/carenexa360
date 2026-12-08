import { GripHorizontal, Search } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { Visit } from "../../../lib/types";
import type { VisitIssue } from "./issues";
import { HEADER_HEIGHT, NAME_WIDTH, NAME_WIDTH_NARROW, useLaneLayout } from "./layout";
import type { ScheduleView } from "./prefs";
import type { ColourBy } from "./styles";
import {
  MINUTES_PER_DAY,
  SNAP_MINUTES,
  formatDuration,
  minutesToTime,
  snapMinutes,
  timeToMinutes,
} from "./time";
import { RowLane, TimelineRow, type CardHandlers, type Ghost } from "./TimelineRow";
import type { CarerChip, CarerRef, OpenMenuHandler, RescheduleHandler, ScheduleRow } from "./types";

const HOURS = Array.from({ length: 24 }, (_, i) => i);
/** Pointer movement below this is a click, not a drag. */
const CLICK_THRESHOLD_PX = 5;
/** Dragging this close to the carers pane's edge scrolls it. */
const AUTOSCROLL_EDGE_PX = 48;
const MIN_PANE = 72;

function carerIdOf(rowKey: string): number | null {
  return rowKey.startsWith("carer:") ? Number(rowKey.slice("carer:".length)) : null;
}

function clashes(visits: Visit[], start: number, end: number, excludeId: number): boolean {
  return visits.some(
    (v) =>
      v.id !== excludeId &&
      v.status !== "cancelled" &&
      timeToMinutes(v.start_time) < end &&
      timeToMinutes(v.end_time) > start,
  );
}

function useNameWidth(): number {
  const query = "(min-width: 640px)";
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setWide(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return wide ? NAME_WIDTH : NAME_WIDTH_NARROW;
}

export interface DayViewProps {
  date: string;
  isToday: boolean;
  nowMinutes: number;
  view: ScheduleView;
  pxPerMinute: number;
  colourBy: ColourBy;
  rows: ScheduleRow[];
  /** Sort, search, filters and conflicts: sits between the two panes. */
  rowsToolbar: ReactNode;
  emptyMessage: ReactNode;
  /** Carer view: visits with no carer, after the search. */
  unassigned: Visit[];
  unassignedSummary: { count: number; minutes: number };
  unassignedSearch: string;
  onUnassignedSearch: (value: string) => void;
  /** Client view: carers to drag onto clients. */
  carerPool: CarerChip[];
  /** Every carer's calls that day, rows filtered out or not, for clash checks while dragging. */
  carerVisits: Map<number, Visit[]>;
  carerNames: Map<number, string>;
  issuesByVisit: Map<number, VisitIssue[]>;
  highlightVisitId: number | null;
  paneHeight: number;
  onPaneHeight: (height: number) => void;
  /** The data on screen is still the previous day's while this one loads. */
  isLoading: boolean;
  canSchedule: boolean;
  canViewLiveMap: boolean;
  onCarerLocation: (userId: number) => void;
  onReschedule: RescheduleHandler;
  onOpenMenu: OpenMenuHandler;
  onBook: (carer: CarerRef, startTime?: string, serviceUserId?: number) => void;
}

interface DragState {
  visit: Visit;
  mode: "move" | "resize";
  startX: number;
  startY: number;
  /** Minutes between the call's start and where it was grabbed. */
  grabOffset: number;
  originalStart: number;
  originalEnd: number;
  originalRowKey: string;
  rowKey: string;
  lane: HTMLElement;
  start: number;
  end: number;
  moved: boolean;
}

interface ChipDragState {
  chip: CarerChip;
  x: number;
  y: number;
  moved: boolean;
}

export function DayView(props: DayViewProps) {
  const {
    isToday,
    nowMinutes,
    view,
    pxPerMinute,
    colourBy,
    rows,
    rowsToolbar,
    emptyMessage,
    unassigned,
    unassignedSummary,
    unassignedSearch,
    onUnassignedSearch,
    carerPool,
    issuesByVisit,
    highlightVisitId,
    paneHeight,
    onPaneHeight,
    isLoading,
    canSchedule,
    canViewLiveMap,
    onCarerLocation,
  } = props;

  const nameWidth = useNameWidth();
  const timelineWidth = MINUTES_PER_DAY * pxPerMinute;
  const contentWidth = nameWidth + timelineWidth;

  const rootRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // The pointer handlers below are attached once; they read the latest props from here.
  const live = useRef(props);
  const nameWidthRef = useRef(nameWidth);
  useLayoutEffect(() => {
    live.current = props;
    nameWidthRef.current = nameWidth;
  });

  // ── Two panes, one timeline: keep their horizontal scroll in step ──────────
  function syncFrom(source: HTMLDivElement | null, target: HTMLDivElement | null) {
    if (source && target && target.scrollLeft !== source.scrollLeft) target.scrollLeft = source.scrollLeft;
  }

  const [topWidth, setTopWidth] = useState(0);
  useEffect(() => {
    const el = topRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setTopWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Open each day scrolled to where the work is: now, on today; otherwise the first call.
  const scrolledFor = useRef<string | null>(null);
  useLayoutEffect(() => {
    const key = `${props.date}|${pxPerMinute}|${view}`;
    const bottom = bottomRef.current;
    if (isLoading || !bottom || scrolledFor.current === key) return;
    let target: number;
    if (isToday) {
      target = nowMinutes - 90;
    } else {
      const starts = [...rows.flatMap((r) => r.visits), ...unassigned].map((v) => timeToMinutes(v.start_time));
      target = (starts.length ? Math.min(...starts) : 7 * 60) - 30;
    }
    bottom.scrollLeft = Math.max(0, target * pxPerMinute);
    syncFrom(bottom, topRef.current);
    scrolledFor.current = key;
  }, [props.date, pxPerMinute, view, isLoading, isToday, nowMinutes, rows, unassigned]);

  // ── Resizing the unassigned pane ─────────────────────────────────────────
  // Follows the pointer while the divider is dragged; saved when it's let go.
  const [draggedPane, setDraggedPane] = useState<number | null>(null);
  const pane = draggedPane ?? paneHeight;

  function maxPane(): number {
    return Math.max(MIN_PANE, (rootRef.current?.getBoundingClientRect().height ?? 600) - 220);
  }

  function startPaneResize(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = pane;
    let latest = startHeight;
    const onMove = (e: PointerEvent) => {
      latest = Math.round(Math.max(MIN_PANE, Math.min(maxPane(), startHeight + e.clientY - startY)));
      setDraggedPane(latest);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      onPaneHeight(latest);
      setDraggedPane(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function nudgePane(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    onPaneHeight(Math.max(MIN_PANE, Math.min(maxPane(), pane + (event.key === "ArrowDown" ? 24 : -24))));
  }

  // ── Dragging visits (move, resize, reassign) and carers (client view) ─────
  const dragRef = useRef<DragState | null>(null);
  const [ghost, setGhost] = useState<(Ghost & { rowKey: string }) | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);

  const chipDragRef = useRef<ChipDragState | null>(null);
  const [chipDrag, setChipDrag] = useState<ChipDragState | null>(null);
  // A drag that ends back on the chip still fires a click; this stops it opening the booking form too.
  const suppressChipClick = useRef(false);

  const handlers = useMemo<CardHandlers>(
    () => ({
      onPointerDown: (event, visit, mode) => {
        if (event.button !== 0) return;
        event.preventDefault();
        const lane = event.currentTarget.closest<HTMLElement>("[data-row-key]");
        if (!lane) return;
        // Keep receiving the pointer even if it's let go outside the window.
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Not supported for this pointer: the window listeners still work.
        }
        const start = timeToMinutes(visit.start_time);
        const end = timeToMinutes(visit.end_time);
        const pointer = (event.clientX - lane.getBoundingClientRect().left) / live.current.pxPerMinute;
        const rowKey = lane.dataset.rowKey ?? "";
        dragRef.current = {
          visit,
          mode,
          startX: event.clientX,
          startY: event.clientY,
          grabOffset: pointer - start,
          originalStart: start,
          originalEnd: end,
          originalRowKey: rowKey,
          rowKey,
          lane,
          start,
          end,
          moved: false,
        };
      },
      onKeyboardOpen: (visit, element) => {
        const rect = element.getBoundingClientRect();
        live.current.onOpenMenu(visit, rect.left, rect.bottom + 4);
      },
      onContextMenu: (visit, x, y) => live.current.onOpenMenu(visit, x, y),
    }),
    [],
  );

  const onEmptyClick = useMemo(
    () => (rowKey: string, minutes: number) => {
      const carerId = carerIdOf(rowKey);
      if (carerId === null) return;
      const name = live.current.rows.find((r) => r.key === rowKey)?.name ?? "";
      live.current.onBook({ user_id: carerId, name }, minutesToTime(minutes));
    },
    [],
  );

  function startChipDrag(event: ReactPointerEvent<HTMLButtonElement>, chip: CarerChip) {
    if (event.button !== 0 || !canSchedule) return;
    event.preventDefault();
    chipDragRef.current = { chip, x: event.clientX, y: event.clientY, moved: false };
  }

  useEffect(() => {
    function endVisitDrag() {
      dragRef.current = null;
      setGhost(null);
      setDraggingId(null);
    }

    function autoScroll(e: PointerEvent) {
      const pane = bottomRef.current;
      if (!pane) return;
      const rect = pane.getBoundingClientRect();
      if (e.clientY > rect.bottom - AUTOSCROLL_EDGE_PX) pane.scrollTop += 16;
      else if (e.clientY < rect.top + AUTOSCROLL_EDGE_PX && e.clientY > rect.top - 4) pane.scrollTop -= 16;
      if (e.clientX > rect.right - AUTOSCROLL_EDGE_PX) pane.scrollLeft += 16;
      else if (e.clientX < rect.left + nameWidthRef.current + AUTOSCROLL_EDGE_PX) pane.scrollLeft -= 16;
    }

    function onMove(e: PointerEvent) {
      const chip = chipDragRef.current;
      if (chip) {
        if (Math.abs(e.clientX - chip.x) > CLICK_THRESHOLD_PX || Math.abs(e.clientY - chip.y) > CLICK_THRESHOLD_PX) {
          chip.moved = true;
        }
        chip.x = e.clientX;
        chip.y = e.clientY;
        if (chip.moved) setChipDrag({ ...chip });
        return;
      }

      const d = dragRef.current;
      if (!d) return;
      const p = live.current;
      if (!d.moved) {
        const far =
          Math.abs(e.clientX - d.startX) > CLICK_THRESHOLD_PX || Math.abs(e.clientY - d.startY) > CLICK_THRESHOLD_PX;
        if (!far || !p.canSchedule) return;
        d.moved = true;
        setDraggingId(d.visit.id);
      }

      // In the carer view a row is a carer, so dropping on another row reassigns.
      // In the client view a row is a person receiving care: the call stays on it.
      if (d.mode === "move" && p.view === "carer") {
        const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-row-key]");
        if (hit && (hit.dataset.dropKind === "carer" || hit.dataset.dropKind === "unassigned")) {
          d.lane = hit;
          d.rowKey = hit.dataset.rowKey ?? d.rowKey;
        }
      }

      const pointer = (e.clientX - d.lane.getBoundingClientRect().left) / p.pxPerMinute;
      if (d.mode === "move") {
        const duration = d.originalEnd - d.originalStart;
        d.start = Math.max(0, Math.min(MINUTES_PER_DAY - duration, snapMinutes(pointer - d.grabOffset)));
        d.end = d.start + duration;
      } else {
        d.end = Math.max(d.originalStart + SNAP_MINUTES, Math.min(MINUTES_PER_DAY, snapMinutes(pointer)));
      }

      const carerId = carerIdOf(d.rowKey);
      setGhost({
        rowKey: d.rowKey,
        visit: d.visit,
        start: d.start,
        end: d.end,
        conflict: carerId !== null && clashes(p.carerVisits.get(carerId) ?? [], d.start, d.end, d.visit.id),
      });
      autoScroll(e);
    }

    function onUp(e: PointerEvent) {
      const p = live.current;
      const chip = chipDragRef.current;
      if (chip) {
        chipDragRef.current = null;
        setChipDrag(null);
        if (!chip.moved) return; // a click: the chip's onClick books a visit
        suppressChipClick.current = true;
        const under = document.elementFromPoint(e.clientX, e.clientY);
        const card = under?.closest<HTMLElement>("[data-visit-id]");
        if (card) {
          const visitId = Number(card.dataset.visitId);
          if (!visitId || Number(card.dataset.carerId) === chip.chip.user_id) return;
          p.onReschedule(
            { id: visitId, carer_id: chip.chip.user_id, carer_name: chip.chip.name },
            `Couldn't give that visit to ${chip.chip.name}.`,
          );
          return;
        }
        // Open time on a client's row: book a new call for them with this carer.
        const lane = under?.closest<HTMLElement>("[data-service-user-id]");
        if (!lane) return;
        const minutes = snapMinutes((e.clientX - lane.getBoundingClientRect().left) / p.pxPerMinute);
        p.onBook(
          { user_id: chip.chip.user_id, name: chip.chip.name },
          minutesToTime(Math.max(0, Math.min(23 * 60, minutes))),
          Number(lane.dataset.serviceUserId),
        );
        return;
      }

      const d = dragRef.current;
      if (!d) return;
      endVisitDrag();
      if (!d.moved) {
        p.onOpenMenu(d.visit, e.clientX, e.clientY);
        return;
      }
      if (d.mode === "resize") {
        if (d.end !== d.originalEnd) {
          p.onReschedule({ id: d.visit.id, end_time: minutesToTime(d.end) }, "Couldn't change how long that visit is.");
        }
        return;
      }
      const carerChanged = p.view === "carer" && d.rowKey !== d.originalRowKey;
      if (!carerChanged && d.start === d.originalStart) return;
      const carerId = carerIdOf(d.rowKey);
      const carerName = carerId !== null ? (p.carerNames.get(carerId) ?? null) : null;
      p.onReschedule(
        {
          id: d.visit.id,
          start_time: minutesToTime(d.start),
          end_time: minutesToTime(d.end),
          ...(carerChanged ? { carer_id: carerId, carer_name: carerName } : {}),
        },
        carerChanged
          ? carerId === null
            ? "Couldn't unassign that visit."
            : `Couldn't give that visit to ${carerName ?? "that carer"}.`
          : "Couldn't move that visit.",
      );
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (dragRef.current) endVisitDrag();
      if (chipDragRef.current) {
        chipDragRef.current = null;
        setChipDrag(null);
      }
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", endVisitDrag);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", endVisitDrag);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const unassignedLayout = useLaneLayout(unassigned, "stack");
  const carerDragActive = Boolean(chipDrag?.moved);

  const nowLabel = minutesToTime(nowMinutes);
  const nowLine = isToday ? (
    <div
      className="pointer-events-none absolute bottom-0 top-0 z-10 w-0.5 bg-coral/80"
      style={{ left: nameWidth + nowMinutes * pxPerMinute - 1 }}
      aria-hidden
    />
  ) : null;

  const corner =
    view === "carer" ? (
      <label className="relative flex w-full items-center">
        <span className="sr-only">Search unassigned visits</span>
        <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-inksoft" aria-hidden />
        <input
          type="search"
          value={unassignedSearch}
          onChange={(e) => onUnassignedSearch(e.target.value)}
          placeholder="Search unassigned"
          className="h-8 w-full rounded-lg border border-line bg-white pl-7 pr-2 text-sm text-ink placeholder:text-inksoft focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/30"
        />
      </label>
    ) : (
      <span className="px-1 text-xs font-semibold uppercase tracking-wide text-inksoft">Carers</span>
    );

  const laneCommon = {
    pxPerMinute,
    timelineWidth,
    colourBy,
    issuesByVisit,
    highlightVisitId,
    draggingVisitId: draggingId,
    carerDragActive,
    handlers,
  };

  return (
    <div ref={rootRef} className={`flex min-h-0 flex-1 flex-col transition-opacity ${isLoading ? "opacity-60" : ""}`}>
      {/* Top pane: the hour header, then unassigned visits (carer view) or carers to drag (client view). */}
      <div
        ref={topRef}
        onScroll={() => syncFrom(topRef.current, bottomRef.current)}
        className="shrink-0 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]"
        // Scroll padding keeps a focused card clear of the sticky name column and hour header.
        style={{
          height: pane,
          maxHeight: `max(${MIN_PANE}px, calc(100% - 220px))`,
          scrollPaddingLeft: nameWidth,
          scrollPaddingTop: HEADER_HEIGHT,
        }}
      >
        <div className="relative" style={{ width: contentWidth }}>
          <div className="sticky top-0 z-30 flex border-b border-line bg-white" style={{ height: HEADER_HEIGHT }}>
            <div
              className="sticky left-0 z-30 flex shrink-0 items-center border-r border-line bg-white px-2"
              style={{ width: nameWidth }}
            >
              {corner}
            </div>
            <div className="relative shrink-0" style={{ width: timelineWidth }}>
              {HOURS.map((hour) => (
                <div
                  key={hour}
                  className="absolute top-0 flex h-full items-end border-l border-line pb-1.5 pl-1.5 text-xs font-medium tabular-nums text-inksoft"
                  style={{ left: hour * 60 * pxPerMinute, width: 60 * pxPerMinute }}
                >
                  {String(hour).padStart(2, "0")}:00
                </div>
              ))}
              {isToday && (
                <div
                  className="absolute top-1 z-10 -translate-x-1/2 rounded-full bg-coral px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white shadow-sm"
                  style={{ left: nowMinutes * pxPerMinute }}
                  title="Now"
                >
                  {nowLabel}
                </div>
              )}
            </div>
          </div>

          {view === "carer" ? (
            <div className="flex border-b border-line bg-ambertint/15">
              <div
                className="sticky left-0 z-20 flex shrink-0 flex-col justify-center border-r border-line bg-white px-3 py-2"
                style={{ width: nameWidth, minHeight: unassignedLayout.height }}
              >
                <p className="text-sm font-semibold text-ink">
                  {unassignedSummary.count} unassigned visit{unassignedSummary.count === 1 ? "" : "s"}
                </p>
                <p className="text-xs text-inksoft">
                  {unassignedSummary.count === 0
                    ? "Every visit has a carer"
                    : `${formatDuration(unassignedSummary.minutes)} to fill${
                        unassignedSearch ? ` · ${unassigned.length} match` : ""
                      }`}
                </p>
              </div>
              <RowLane
                {...laneCommon}
                {...unassignedLayout}
                rowKey="unassigned"
                dropKind="unassigned"
                layout="stack"
                visits={unassigned}
                labelBy="client"
                ghost={ghost?.rowKey === "unassigned" ? ghost : null}
              />
            </div>
          ) : (
            <div className="flex border-b border-line bg-ambertint/15">
              <div
                className="sticky left-0 z-20 flex shrink-0 flex-col justify-center border-r border-line bg-white px-3 py-2"
                style={{ width: nameWidth }}
              >
                <p className="text-sm font-semibold text-ink">Drag a carer</p>
                <p className="text-xs text-inksoft">onto a visit to give it to them, or onto open time to book one</p>
              </div>
              <div
                className="sticky z-10 flex flex-wrap content-start items-start gap-1.5 p-2"
                style={{ left: nameWidth, width: Math.max(0, topWidth - nameWidth) }}
              >
                {carerPool.map((chip) => (
                  <div key={chip.user_id} className="flex items-center gap-1">
                    <button
                      type="button"
                      onPointerDown={(e) => startChipDrag(e, chip)}
                      onClick={() => {
                        if (suppressChipClick.current) {
                          suppressChipClick.current = false;
                          return;
                        }
                        if (canSchedule) props.onBook({ user_id: chip.user_id, name: chip.name });
                      }}
                      style={{ touchAction: "none" }}
                      title={`${chip.name}: ${chip.load} visit${chip.load === 1 ? "" : "s"} that day. Drag onto a client or a visit, or click to book a visit.`}
                      className={`flex cursor-grab items-center gap-1.5 rounded-full border bg-white py-1 pl-3 pr-1.5 text-xs font-medium text-ink shadow-sm transition-colors duration-150 hover:border-teal hover:text-teal active:cursor-grabbing ${
                        chipDrag?.chip.user_id === chip.user_id ? "border-teal opacity-40" : "border-line"
                      }`}
                    >
                      {chip.name}
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                          chip.load === 0 ? "bg-paper text-inksoft" : "bg-tealtint text-teal"
                        }`}
                      >
                        {chip.load}
                      </span>
                    </button>
                    {chip.checkedIn && canViewLiveMap && (
                      <button
                        type="button"
                        onClick={() => onCarerLocation(chip.user_id)}
                        title={`${chip.name} is checked in — see where they are on the Live Map`}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-lime/40 bg-limetint text-lime shadow-sm transition-colors duration-150 hover:bg-lime hover:text-white"
                      >
                        <span className="h-2 w-2 animate-pulse rounded-full bg-current" />
                      </button>
                    )}
                  </div>
                ))}
                {carerPool.length === 0 && <span className="text-xs text-inksoft">No carers in this branch.</span>}
              </div>
            </div>
          )}
          {nowLine}
        </div>
      </div>

      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize the unassigned visits panel"
        aria-valuenow={pane}
        tabIndex={0}
        onPointerDown={startPaneResize}
        onKeyDown={nudgePane}
        className="group flex h-2.5 shrink-0 cursor-row-resize items-center justify-center border-y border-line bg-paper hover:bg-tealtint focus-visible:bg-tealtint focus-visible:outline-none"
        style={{ touchAction: "none" }}
      >
        <GripHorizontal className="h-3 w-6 text-inksoft/60 group-hover:text-teal" aria-hidden />
      </div>

      {rowsToolbar}

      {/* Bottom pane: one row per carer (or client). */}
      <div
        ref={bottomRef}
        onScroll={() => syncFrom(bottomRef.current, topRef.current)}
        className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable]"
        style={{ scrollPaddingLeft: nameWidth }}
      >
        <div className="relative" style={{ width: contentWidth, minHeight: "100%" }}>
          {rows.map((row) => (
            <TimelineRow
              key={row.key}
              {...laneCommon}
              row={row}
              nameWidth={nameWidth}
              canViewLiveMap={canViewLiveMap}
              onCarerLocation={onCarerLocation}
              ghost={ghost?.rowKey === row.key ? ghost : null}
              onEmptyClick={view === "carer" && canSchedule ? onEmptyClick : undefined}
              emptyClickHint={view === "carer" && canSchedule ? "Click open time to book a visit with this carer" : undefined}
            />
          ))}
          {rows.length === 0 && (
            <div className="sticky left-0 flex items-center justify-center py-12 text-sm text-inksoft" style={{ width: topWidth || "100%" }}>
              {emptyMessage}
            </div>
          )}
          {nowLine}
        </div>
      </div>

      {chipDrag?.moved &&
        // On <body>, not inside the scrolling panes: a `position: fixed` element
        // inside a scroll container drifts with it in some mobile browsers.
        createPortal(
          <div
            className="pointer-events-none fixed z-[100] flex items-center gap-1.5 rounded-full border border-teal bg-white py-1 pl-3 pr-2 text-xs font-medium text-ink shadow-lg"
            style={{ left: chipDrag.x + 12, top: chipDrag.y + 12 }}
          >
            {chipDrag.chip.name}
            <span className="rounded-full bg-tealtint px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal">
              Drop on a visit or open time
            </span>
          </div>,
          document.body,
        )}
    </div>
  );
}
