import { MapPin, Pill } from "lucide-react";
import { memo, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from "react";
import type { Visit } from "../../../lib/types";
import type { VisitIssue } from "./issues";
import type { ScheduleView } from "./prefs";
import { cardTone, type ColourBy } from "./styles";
import { bookedMinutes, dayHeading, formatDuration } from "./time";
import type { CarerRef, OpenMenuHandler, RescheduleHandler, ScheduleRow } from "./types";
import { DoubleUpMark, IssueMark, StatusMark } from "./VisitCard";
import { describeVisit } from "./describe";

export interface WeekViewProps {
  days: string[];
  today: string;
  view: ScheduleView;
  colourBy: ColourBy;
  rows: ScheduleRow[];
  rowsToolbar: ReactNode;
  emptyMessage: ReactNode;
  /** Carer view: the week's visits with no carer. */
  unassigned: Visit[];
  carerNames: Map<number, string>;
  issuesByVisit: Map<number, VisitIssue[]>;
  highlightVisitId: number | null;
  isLoading: boolean;
  canSchedule: boolean;
  canViewLiveMap: boolean;
  onCarerLocation: (userId: number) => void;
  onReschedule: RescheduleHandler;
  onOpenMenu: OpenMenuHandler;
  onBook: (carer: CarerRef, startTime?: string, serviceUserId?: number, date?: string) => void;
  onPickDay: (date: string) => void;
}

function byDay(visits: Visit[]): Map<string, Visit[]> {
  const map = new Map<string, Visit[]>();
  for (const visit of visits) map.set(visit.visit_date, [...(map.get(visit.visit_date) ?? []), visit]);
  return map;
}

interface DragInfo {
  visit: Visit;
  rowKey: string;
}

interface WeekRowProps {
  rowKey: string;
  dropKind: "carer" | "unassigned" | "client";
  header: ReactNode;
  headerTone?: string;
  visits: Visit[];
  days: string[];
  today: string;
  labelBy: "client" | "carer";
  colourBy: ColourBy;
  issuesByVisit: Map<number, VisitIssue[]>;
  highlightVisitId: number | null;
  dropTarget: string | null;
  onChipOpen: (visit: Visit, event: MouseEvent<HTMLElement>) => void;
  onChipDragStart: (visit: Visit, rowKey: string, event: DragEvent<HTMLElement>) => void;
  onCellDragOver: (rowKey: string, dropKind: string, date: string, event: DragEvent<HTMLElement>) => void;
  onCellDrop: (rowKey: string, date: string, event: DragEvent<HTMLElement>) => void;
  onCellClick?: (rowKey: string, date: string) => void;
  draggable: boolean;
  nameWidth: number;
  /** Show at most this many chips a day until expanded (the unassigned row can hold dozens). */
  limit?: number;
  expanded?: boolean;
  onExpand?: () => void;
}

const WeekRow = memo(function WeekRow({
  rowKey,
  dropKind,
  header,
  headerTone = "bg-white",
  visits,
  days,
  today,
  labelBy,
  colourBy,
  issuesByVisit,
  highlightVisitId,
  dropTarget,
  onChipOpen,
  onChipDragStart,
  onCellDragOver,
  onCellDrop,
  onCellClick,
  draggable,
  nameWidth,
  limit,
  expanded = false,
  onExpand,
}: WeekRowProps) {
  const perDay = useMemo(() => byDay(visits), [visits]);
  return (
    <div className="contents">
      <div
        className={`sticky left-0 z-20 flex min-h-[56px] flex-col justify-center border-b border-r border-line px-3 py-2 ${headerTone}`}
        style={{ width: nameWidth }}
      >
        {header}
      </div>
      {days.map((date) => {
        const allForDay = perDay.get(date) ?? [];
        const dayVisits = limit && !expanded ? allForDay.slice(0, limit) : allForDay;
        const hidden = allForDay.length - dayVisits.length;
        const cellKey = `${rowKey}|${date}`;
        return (
          <div
            key={date}
            data-week-cell={cellKey}
            onDragOver={(e) => onCellDragOver(rowKey, dropKind, date, e)}
            onDrop={(e) => onCellDrop(rowKey, date, e)}
            onClick={(e) => {
              if (!onCellClick || (e.target as HTMLElement).closest("[data-visit-id]")) return;
              onCellClick(rowKey, date);
            }}
            title={onCellClick ? "Click open space to book a visit on this day" : undefined}
            className={`@container flex min-h-[56px] min-w-0 flex-col gap-1 border-b border-r border-line p-1 ${
              date === today ? "bg-tealtint/25" : ""
            } ${dropTarget === cellKey ? "bg-tealtint ring-2 ring-inset ring-teal" : ""} ${onCellClick ? "cursor-cell" : ""}`}
          >
            {dayVisits.map((visit) => {
              const tone = cardTone(visit, colourBy);
              const issues = issuesByVisit.get(visit.id);
              const label =
                labelBy === "client" ? (visit.service_user_name ?? "—") : (visit.carer_name ?? "Unassigned");
              return (
                <button
                  key={visit.id}
                  type="button"
                  data-visit-id={visit.id}
                  draggable={draggable}
                  onDragStart={(e) => onChipDragStart(visit, rowKey, e)}
                  onClick={(e) => onChipOpen(visit, e)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onChipOpen(visit, e);
                  }}
                  aria-haspopup="menu"
                  title={`${describeVisit(visit, issues)}\nClick for options${draggable ? " · drag to another day or carer" : ""}`}
                  className={`flex w-full min-w-0 items-center gap-1 overflow-hidden rounded-full border pr-2 text-left text-[11px] leading-tight shadow-sm transition-[box-shadow,filter] duration-150 hover:shadow-md hover:brightness-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal ${tone.bg} ${tone.text} ${
                    labelBy === "carer" && visit.carer_id === null ? "border-dashed border-inksoft/50" : tone.border
                  } ${issues?.some((i) => i.level === "error") ? "ring-2 ring-coral/70" : ""} ${
                    highlightVisitId === visit.id ? "ring-4 ring-teal animate-pulse" : ""
                  } ${draggable ? "cursor-grab active:cursor-grabbing" : ""}`}
                >
                  <span className={`w-1 self-stretch ${tone.accent}`} aria-hidden />
                  <span className="shrink-0 py-1 font-semibold tabular-nums">{visit.start_time}</span>
                  <span
                    className={`min-w-0 flex-1 truncate py-1 ${labelBy === "carer" && visit.carer_id === null ? "italic text-inksoft" : ""} ${
                      visit.status === "cancelled" ? "line-through" : ""
                    }`}
                  >
                    {label}
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-[10px] text-inksoft">
                    <StatusMark visit={visit} />
                    {/* Narrow day columns keep only the marks that need acting on. */}
                    <span className="hidden items-center gap-1 @min-[170px]:flex">
                      <DoubleUpMark visit={visit} />
                      {visit.medication_tasks && <Pill className="h-3 w-3" aria-label="Medication" />}
                    </span>
                    <IssueMark issues={issues} />
                  </span>
                </button>
              );
            })}
            {hidden > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onExpand?.();
                }}
                className="rounded-full px-2 py-0.5 text-left text-[11px] font-semibold text-teal hover:bg-tealtint"
              >
                +{hidden} more
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
});

// Narrow enough for all seven days to fit a laptop screen beside the sidebar.
const WEEK_NAME_WIDTH = 176;
const DAY_MIN_WIDTH = 116;

/** How many unassigned chips a day shows before "+N more". */
const UNASSIGNED_LIMIT = 4;

/**
 * The week at a glance: one column per day, each call a compact chip. Drag a
 * chip to another day (or, by carer, to another carer) to move it; click a
 * day's heading to open that day on the timeline.
 */
export function WeekView({
  days,
  today,
  view,
  colourBy,
  rows,
  rowsToolbar,
  emptyMessage,
  unassigned,
  carerNames,
  issuesByVisit,
  highlightVisitId,
  isLoading,
  canSchedule,
  canViewLiveMap,
  onCarerLocation,
  onReschedule,
  onOpenMenu,
  onBook,
  onPickDay,
}: WeekViewProps) {
  const nameWidth = WEEK_NAME_WIDTH;
  const dragRef = useRef<DragInfo | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [showAllUnassigned, setShowAllUnassigned] = useState(false);

  const dayTotals = useMemo(() => {
    // By client, unassigned calls already sit in their client's row.
    const all = [...rows.flatMap((r) => r.visits), ...(view === "carer" ? unassigned : [])];
    const seen = new Set<number>();
    const unique = all.filter((v) => (seen.has(v.id) ? false : (seen.add(v.id), true)));
    const perDay = byDay(unique);
    return new Map(
      days.map((d) => {
        const list = (perDay.get(d) ?? []).filter((v) => v.status !== "cancelled");
        return [d, { count: list.length, minutes: bookedMinutes(list) }];
      }),
    );
  }, [rows, unassigned, days, view]);

  // Handlers read the current props through closures; WeekRow is memoised on
  // its data, so these are kept stable with useMemo + refs where it matters.
  const live = useRef({ view, carerNames, onReschedule, onOpenMenu, onBook, rows });
  useLayoutEffect(() => {
    live.current = { view, carerNames, onReschedule, onOpenMenu, onBook, rows };
  });

  const handlers = useMemo(
    () => ({
      onChipOpen: (visit: Visit, event: MouseEvent<HTMLElement>) => {
        // Keyboard "clicks" carry no pointer position: open under the chip instead.
        if (event.detail === 0 || (event.clientX === 0 && event.clientY === 0)) {
          const rect = event.currentTarget.getBoundingClientRect();
          live.current.onOpenMenu(visit, rect.left, rect.bottom + 4);
        } else {
          live.current.onOpenMenu(visit, event.clientX, event.clientY);
        }
      },
      onChipDragStart: (visit: Visit, rowKey: string, event: DragEvent<HTMLElement>) => {
        dragRef.current = { visit, rowKey };
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", String(visit.id));
      },
      onCellDragOver: (rowKey: string, dropKind: string, date: string, event: DragEvent<HTMLElement>) => {
        const drag = dragRef.current;
        if (!drag) return;
        // By client, a call can only move to another day for the same person.
        const allowed = live.current.view === "carer" ? dropKind !== "client" : rowKey === drag.rowKey;
        if (!allowed) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setDropTarget(`${rowKey}|${date}`);
      },
      onCellDrop: (rowKey: string, date: string, event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        const drag = dragRef.current;
        dragRef.current = null;
        setDropTarget(null);
        if (!drag) return;
        const p = live.current;
        const newCarer = p.view === "carer" && rowKey !== drag.rowKey;
        const newDay = date !== drag.visit.visit_date;
        if (!newCarer && !newDay) return;
        const carerId = rowKey.startsWith("carer:") ? Number(rowKey.slice(6)) : null;
        const carerName = carerId !== null ? (p.carerNames.get(carerId) ?? null) : null;
        p.onReschedule(
          {
            id: drag.visit.id,
            ...(newDay ? { visit_date: date } : {}),
            ...(newCarer ? { carer_id: carerId, carer_name: carerName } : {}),
          },
          newCarer
            ? carerId === null
              ? "Couldn't unassign that visit."
              : `Couldn't give that visit to ${carerName ?? "that carer"}.`
            : "Couldn't move that visit to that day.",
        );
      },
      onCellClick: (rowKey: string, date: string) => {
        if (!rowKey.startsWith("carer:")) return;
        const carerId = Number(rowKey.slice(6));
        const name = live.current.rows.find((r) => r.key === rowKey)?.name ?? "";
        live.current.onBook({ user_id: carerId, name }, undefined, undefined, date);
      },
    }),
    [],
  );

  function rowHeader(row: ScheduleRow) {
    const isLive = row.kind === "carer" && row.checkedIn && canViewLiveMap;
    return (
      <>
        {isLive ? (
          <button
            type="button"
            onClick={() => onCarerLocation(row.id)}
            title={`${row.name} is checked in — see where they are on the Live Map`}
            className="-ml-1 flex min-w-0 items-center gap-1.5 rounded-full py-0.5 pl-1 pr-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-limetint"
          >
            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-lime" aria-hidden />
            <span className="truncate">{row.name}</span>
            <MapPin className="h-3 w-3 shrink-0 text-lime" aria-hidden />
          </button>
        ) : (
          <span className="truncate text-sm font-medium text-ink">{row.name}</span>
        )}
        <span className="mt-1 flex min-w-0 items-center gap-1.5">
          <span className="shrink-0 rounded-full bg-paper px-2 py-0.5 text-[11px] font-semibold tabular-nums text-ink ring-1 ring-line">
            {formatDuration(row.minutes)}
          </span>
          {row.uncovered ? (
            <span className="truncate rounded-full bg-coraltint px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-coral">
              No care booked
            </span>
          ) : (
            row.note && <span className="truncate text-[11px] text-inksoft">{row.note}</span>
          )}
        </span>
      </>
    );
  }

  const common = {
    days,
    today,
    colourBy,
    issuesByVisit,
    highlightVisitId,
    dropTarget,
    draggable: canSchedule,
    nameWidth,
    ...handlers,
  };

  return (
    <div className={`flex min-h-0 flex-1 flex-col transition-opacity ${isLoading ? "opacity-60" : ""}`}>
      {rowsToolbar}
      <div
        className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable]"
        style={{ scrollPaddingLeft: nameWidth, scrollPaddingTop: 40 }}
        onDragEnd={() => {
          dragRef.current = null;
          setDropTarget(null);
        }}
      >
        {/* The days share the width; each keeps room for a readable chip, and scrolls if the screen is too narrow. */}
        <div
          className="grid w-full"
          style={{ gridTemplateColumns: `${nameWidth}px repeat(7, minmax(${DAY_MIN_WIDTH}px, 1fr))`, minWidth: nameWidth + 7 * DAY_MIN_WIDTH }}
        >
          {/* Day headings */}
          <div className="sticky left-0 top-0 z-30 border-b border-r border-line bg-white" style={{ width: nameWidth }} />
          {days.map((date) => {
            const { weekday, day } = dayHeading(date);
            const totals = dayTotals.get(date);
            return (
              <button
                key={date}
                type="button"
                onClick={() => onPickDay(date)}
                title="Open this day on the timeline"
                className={`sticky top-0 z-20 flex min-w-0 flex-col border-b border-r border-line px-2 py-1.5 text-left transition-colors duration-150 hover:bg-paper ${
                  date === today ? "bg-tealtint" : "bg-white"
                }`}
              >
                <span className={`whitespace-nowrap text-sm font-semibold ${date === today ? "text-teal" : "text-ink"}`}>
                  {weekday} {day}
                </span>
                <span className="truncate text-[11px] text-inksoft">
                  {totals?.count ?? 0} visit{totals?.count === 1 ? "" : "s"} · {formatDuration(totals?.minutes ?? 0)}
                </span>
              </button>
            );
          })}

          {view === "carer" && (
            <WeekRow
              {...common}
              rowKey="unassigned"
              dropKind="unassigned"
              headerTone="bg-ambertint/40"
              header={
                <>
                  <span className="text-sm font-semibold text-ink">Unassigned</span>
                  <span className="mt-0.5 text-[11px] text-inksoft">
                    {unassigned.filter((v) => v.status !== "cancelled").length} visits ·{" "}
                    {formatDuration(bookedMinutes(unassigned))}
                  </span>
                  {showAllUnassigned && (
                    <button
                      type="button"
                      onClick={() => setShowAllUnassigned(false)}
                      className="mt-1 self-start text-[11px] font-semibold text-teal hover:underline"
                    >
                      Show fewer
                    </button>
                  )}
                </>
              }
              visits={unassigned}
              labelBy="client"
              limit={UNASSIGNED_LIMIT}
              expanded={showAllUnassigned}
              onExpand={() => setShowAllUnassigned(true)}
            />
          )}

          {rows.map((row) => (
            <WeekRow
              key={row.key}
              {...common}
              rowKey={row.key}
              dropKind={row.kind}
              headerTone={row.uncovered ? "bg-coraltint/40" : "bg-white"}
              header={rowHeader(row)}
              visits={row.visits}
              labelBy={row.kind === "carer" ? "client" : "carer"}
              onCellClick={row.kind === "carer" && canSchedule ? handlers.onCellClick : undefined}
            />
          ))}
        </div>
        {rows.length === 0 && (
          <div className="flex items-center justify-center py-12 text-sm text-inksoft">{emptyMessage}</div>
        )}
      </div>
    </div>
  );
}
