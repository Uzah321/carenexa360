import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Alert, Card, FormField, Input, PageHeader, Select } from "../../../design-system";
import { ACCESS, deliversVisits } from "../../../lib/access";
import { useAuth } from "../../../lib/auth-context";
import type { Visit, VisitStatus } from "../../../lib/types";
import { useBranches } from "../../organization/api";
import { useStaff } from "../../staff/api";
import { useServiceUsers } from "../../service-users/api";
import { useLiveMap } from "../../tracking/api";
import { AssignTaskModal } from "../components/AssignTaskModal";
import { EditVisitModal } from "../components/EditVisitModal";
import { useRescheduleVisit, useVisits } from "../api";
import { TIME_BANDS, TIME_BAND_LABEL, TIME_BAND_STYLE, timeBandFor, timeBandRange } from "../timeBands";
import { addDays, todayIso } from "../../../lib/dates";
import { tenantMinutesNow } from "../../../lib/preferences";
import { branchOptionLabel } from "../../organization/branchLabel";

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES_PER_DAY = 24 * 60;
const PX_PER_MINUTE = 1; // 1 hour column = 60px — keeps the minutes-to-pixels math trivial.
const NAME_COLUMN_WIDTH = 200;
const ROW_HEIGHT = 60;
const HEADER_HEIGHT = 36;
const SNAP_MINUTES = 15; // drag/resize snaps to quarter-hour increments
const CLICK_THRESHOLD_PX = 5; // pointer movement below this counts as a click, not a drag

const STATUS_STYLE: Record<VisitStatus, { bg: string; text: string; border: string }> = {
  scheduled: { bg: "bg-skytint", text: "text-sky", border: "border-sky" },
  in_progress: { bg: "bg-ambertint", text: "text-amber", border: "border-amber" },
  completed: { bg: "bg-limetint", text: "text-lime", border: "border-lime" },
  missed: { bg: "bg-coraltint", text: "text-coral", border: "border-coral" },
  cancelled: { bg: "bg-paper", text: "text-inksoft", border: "border-line" },
};

/** In time-of-day colouring the fill shows the part of the day, so status gets a small marker instead. */
const STATUS_DOT: Partial<Record<VisitStatus, string>> = {
  in_progress: "bg-amber animate-pulse",
  completed: "bg-lime",
  missed: "bg-coral",
};

/**
 * Splits a row's overlapping visits into lanes, so a double-up's places (or
 * several open calls at once) sit one above the other instead of on top of
 * each other. Lane count is per cluster of overlapping visits, so a row only
 * thins out where something actually overlaps.
 */
function assignLanes(visits: Visit[]): Map<number, { index: number; count: number }> {
  const result = new Map<number, { index: number; count: number }>();
  const sorted = [...visits].sort(
    (a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time) || (a.slot ?? 1) - (b.slot ?? 1),
  );

  let cluster: Visit[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;

  const closeCluster = () => {
    for (const v of cluster) {
      const lane = result.get(v.id);
      if (lane) lane.count = laneEnds.length;
    }
    cluster = [];
    laneEnds = [];
  };

  for (const visit of sorted) {
    const start = timeToMinutes(visit.start_time);
    const end = timeToMinutes(visit.end_time);
    if (start >= clusterEnd) closeCluster();

    let index = laneEnds.findIndex((laneEnd) => laneEnd <= start);
    if (index === -1) {
      index = laneEnds.length;
      laneEnds.push(end);
    } else {
      laneEnds[index] = end;
    }
    result.set(visit.id, { index, count: 1 });
    cluster.push(visit);
    clusterEnd = Math.max(clusterEnd, end);
  }
  closeCluster();

  return result;
}

type ColourBy = "time" | "status";
const COLOUR_BY_KEY = "schedule.colourBy";

function readColourBy(): ColourBy {
  try {
    return window.localStorage.getItem(COLOUR_BY_KEY) === "status" ? "status" : "time";
  } catch {
    return "time";
  }
}

const LEGEND: { status: VisitStatus; label: string }[] = [
  { status: "scheduled", label: "Scheduled" },
  { status: "in_progress", label: "In progress" },
  { status: "completed", label: "Completed" },
  { status: "missed", label: "Missed" },
  { status: "cancelled", label: "Cancelled" },
];

function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

function minutesToTimeString(minutes: number): string {
  const clamped = Math.max(0, Math.min(MINUTES_PER_DAY - 1, Math.round(minutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

interface CarerDragInfo {
  userId: number;
  name: string;
  x: number;
  y: number;
  moved: boolean;
}

interface DragInfo {
  visit: Visit;
  mode: "move" | "resize";
  pointerStartX: number;
  pointerStartY: number;
  originalStart: number;
  originalEnd: number;
  originalRowIndex: number;
  currentStart: number;
  currentEnd: number;
  currentRowIndex: number;
  moved: boolean;
}

export function SchedulePage() {
  const { user, hasAnyRole } = useAuth();
  const navigate = useNavigate();
  // Live Map is restricted to a smaller role set than Schedule itself — only
  // offer the "view location" jump to people who can actually land on it.
  const canViewLiveMap = hasAnyRole(ACCESS.OPERATIONS_DASHBOARD);
  const [date, setDate] = useState(todayIso);
  // Two ways to read the same day: "client" asks whether everyone's care is
  // covered, "carer" asks whether anyone's round is overloaded.
  const [view, setView] = useState<"client" | "carer">("client");
  // Colour calls by the part of the day (morning/lunch/tea/evening) so
  // they're easy to pick out, or by status to see what's done.
  const [colourBy, setColourByState] = useState<ColourBy>(readColourBy);
  function setColourBy(mode: ColourBy) {
    setColourByState(mode);
    try {
      window.localStorage.setItem(COLOUR_BY_KEY, mode);
    } catch {
      // Storage unavailable (private mode) — the choice just won't persist.
    }
  }
  const [clientSearch, setClientSearch] = useState("");
  const [branchId, setBranchId] = useState<number | null>(null);
  const [editingVisit, setEditingVisit] = useState<Visit | null>(null);
  const [assigningCarer, setAssigningCarer] = useState<{ user_id: number; name: string } | null>(null);
  // Set when a carer is dropped on empty space in a client's row.
  const [assignDraft, setAssignDraft] = useState<{
    carer: { user_id: number; name: string };
    serviceUserId: number;
    startTime: string;
  } | null>(null);
  const [dragError, setDragError] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<DragInfo | null>(null);

  // The carer-pool row's sticky content wrapper must never be wider than what's
  // actually visible, or there isn't room left in its (much wider) containing
  // row for `sticky` to hold it in place once scrolled near the end of the
  // timeline — it'd get shoved back left instead of staying put. Measuring the
  // real viewport (rather than guessing from 100vw) keeps this correct at any
  // sidebar/window width.
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [scrollViewportWidth, setScrollViewportWidth] = useState<number | null>(null);
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setScrollViewportWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Source of truth inside the pointer handlers below (avoids stale closures
  // in the mount-once effect). `dragPreview` state is a snapshot of it kept
  // in sync purely so the render below has something reactive to read —
  // render must never read the ref directly.
  const dragRef = useRef<DragInfo | null>(null);

  // Dragging a *carer* onto a visit is a separate gesture from dragging a visit
  // around, so it gets its own ref/state pair rather than overloading DragInfo.
  const carerDragRef = useRef<CarerDragInfo | null>(null);
  const [carerDrag, setCarerDrag] = useState<CarerDragInfo | null>(null);
  // A drag that ends back on the chip still fires a click; this stops that
  // click from also opening the Assign modal.
  const suppressChipClickRef = useRef(false);

  const { data: branches } = useBranches(user?.tenant_id ?? 0);
  const { data: staff } = useStaff(1, 500);
  const { data: visitsData } = useVisits({ date, per_page: 100 });
  const { data: serviceUsersData } = useServiceUsers(1, { status: "active", perPage: 200 });
  const { data: liveMapData } = useLiveMap(branchId, canViewLiveMap);
  const rescheduleVisit = useRescheduleVisit();

  // Who is actually on duty right now, so a carer's name can jump straight to
  // their live location instead of just opening the assign/drag chip.
  const checkedInUserIds = useMemo(
    () => new Set((liveMapData?.carers ?? []).filter((c) => c.is_checked_in).map((c) => c.user_id)),
    [liveMapData],
  );

  function goToCarerLocation(userId: number) {
    navigate(`/live-map?carer=${userId}`);
  }

  // Memoized so the `?? []` fallback doesn't hand every dependent useMemo a
  // brand-new array identity on each render and defeat their caching.
  const visits = useMemo(() => visitsData?.data ?? [], [visitsData]);

  // Anyone already holding a visit today keeps a row even if their role isn't a
  // visit-delivering one, so a scheduled visit can never become invisible.
  const carerIdsWithVisitsToday = useMemo(
    () => new Set(visits.map((v) => v.carer_id).filter((id): id is number => id !== null)),
    [visits],
  );

  const carers = useMemo(
    () =>
      (staff?.data ?? [])
        .filter((s) => s.employment_status !== "inactive")
        .filter((s) => !branchId || s.branch_id === branchId)
        .filter((s) => deliversVisits(s.roles) || carerIdsWithVisitsToday.has(s.user_id))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [staff, branchId, carerIdsWithVisitsToday],
  );
  const visitsByCarer = useMemo(() => {
    const map = new Map<number | "unassigned", Visit[]>();
    for (const visit of visits) {
      const key = visit.carer_id ?? "unassigned";
      map.set(key, [...(map.get(key) ?? []), visit]);
    }
    return map;
  }, [visits]);

  const clients = useMemo(
    () =>
      (serviceUsersData?.data ?? [])
        .filter((su) => !branchId || su.branch_id === branchId)
        .sort((a, b) => `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`)),
    [serviceUsersData, branchId],
  );

  const visibleClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) => `${c.first_name} ${c.last_name}`.toLowerCase().includes(q));
  }, [clients, clientSearch]);

  const visitsByClient = useMemo(() => {
    const map = new Map<number, Visit[]>();
    for (const visit of visits) {
      map.set(visit.service_user_id, [...(map.get(visit.service_user_id) ?? []), visit]);
    }
    return map;
  }, [visits]);

  // How many visits each carer already holds today — shown on their chip so you
  // can see who is filling up before handing them another one.
  const loadByCarer = useMemo(() => {
    const map = new Map<number, number>();
    for (const visit of visits) {
      if (visit.carer_id === null) continue;
      if (visit.status === "cancelled") continue;
      map.set(visit.carer_id, (map.get(visit.carer_id) ?? 0) + 1);
    }
    return map;
  }, [visits]);

  // The pool keeps every carer all day — a carer does several visits, so they
  // have to stay draggable after the first one.
  const carerPool = useMemo(
    () =>
      (staff?.data ?? [])
        .filter((s) => s.employment_status !== "inactive")
        .filter((s) => !branchId || s.branch_id === branchId)
        .filter((s) => deliversVisits(s.roles))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [staff, branchId],
  );

  const unassignedVisits = visitsByCarer.get("unassigned") ?? [];
  // Only people who actually deliver visits are worth offering an assignment to.
  const carersWithoutVisits = useMemo(
    () =>
      carers.filter(
        (carer) => deliversVisits(carer.roles) && (visitsByCarer.get(carer.user_id) ?? []).length === 0,
      ),
    [carers, visitsByCarer],
  );
  const isToday = date === todayIso();
  const nowMinutes = tenantMinutesNow();

  const timelineWidth = MINUTES_PER_DAY * PX_PER_MINUTE;

  // Row 0 = the always-present "Unassigned" row, rows 1..n = carers in display order.
  // Visit.carer_id references users.id, which is `user_id` here — a staff
  // profile's own `id` is a different primary key and must never be used to
  // match a visit to a row.
  const rowTargets = useMemo<(number | null)[]>(() => [null, ...carers.map((c) => c.user_id)], [carers]);

  // Keep "live" refs so the mount-once pointer effect below always sees fresh
  // data without needing to re-subscribe its window listeners on every render.
  const rowTargetsRef = useRef(rowTargets);
  const rescheduleRef = useRef(rescheduleVisit);
  const viewRef = useRef(view);
  useEffect(() => {
    rowTargetsRef.current = rowTargets;
    rescheduleRef.current = rescheduleVisit;
    viewRef.current = view;
  });

  function hasConflict(carerId: number | null, start: number, end: number, excludeVisitId: number): boolean {
    if (carerId === null) return false;
    const rowVisits = visitsByCarer.get(carerId) ?? [];
    return rowVisits.some((v) => {
      if (v.id === excludeVisitId) return false;
      const vs = timeToMinutes(v.start_time);
      const ve = timeToMinutes(v.end_time);
      return start < ve && end > vs;
    });
  }

  function startDrag(e: React.PointerEvent, visit: Visit, mode: "move" | "resize", rowIndex: number) {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const start = timeToMinutes(visit.start_time);
    const end = timeToMinutes(visit.end_time);
    dragRef.current = {
      visit,
      mode,
      pointerStartX: e.clientX,
      pointerStartY: e.clientY,
      originalStart: start,
      originalEnd: end,
      originalRowIndex: rowIndex,
      currentStart: start,
      currentEnd: end,
      currentRowIndex: rowIndex,
      moved: false,
    };
    setDragPreview({ ...dragRef.current });
  }

  function startCarerDrag(e: React.PointerEvent, carer: { user_id: number; name: string }) {
    e.preventDefault();
    carerDragRef.current = {
      userId: carer.user_id,
      name: carer.name,
      x: e.clientX,
      y: e.clientY,
      moved: false,
    };
    setCarerDrag({ ...carerDragRef.current });
  }

  // Drop a carer onto any visit block to hand that visit to them. Hit-testing
  // with elementFromPoint rather than per-block pointer handlers keeps the drop
  // target working no matter which row the visit is sitting in.
  useEffect(() => {
    function onCarerMove(e: PointerEvent) {
      const d = carerDragRef.current;
      if (!d) return;
      if (Math.abs(e.clientX - d.x) > CLICK_THRESHOLD_PX || Math.abs(e.clientY - d.y) > CLICK_THRESHOLD_PX) {
        d.moved = true;
      }
      d.x = e.clientX;
      d.y = e.clientY;
      setCarerDrag({ ...d });
    }

    function onCarerUp(e: PointerEvent) {
      const d = carerDragRef.current;
      if (!d) return;
      carerDragRef.current = null;
      setCarerDrag(null);

      // Barely moved — let it be a click, which opens the Assign modal instead.
      if (!d.moved) return;
      suppressChipClickRef.current = true;

      const under = document.elementFromPoint(e.clientX, e.clientY);
      const block = under?.closest("[data-visit-id]");

      if (!block) {
        // Dropped on open space in a client's row — there is no visit to take
        // over, so offer to create one for that client at the hour dropped on.
        const lane = under?.closest("[data-service-user-id]");
        if (!lane) return;
        const rect = lane.getBoundingClientRect();
        const minutes = Math.round((e.clientX - rect.left) / PX_PER_MINUTE / 60) * 60;
        setAssignDraft({
          carer: { user_id: d.userId, name: d.name },
          serviceUserId: Number(lane.getAttribute("data-service-user-id")),
          startTime: minutesToTimeString(Math.max(0, Math.min(23 * 60, minutes))),
        });
        return;
      }

      const visitId = Number(block.getAttribute("data-visit-id"));
      const currentCarerId = block.getAttribute("data-carer-id");
      if (!visitId || Number(currentCarerId) === d.userId) return;

      setDragError(null);
      rescheduleRef.current.mutate(
        { id: visitId, carer_id: d.userId },
        {
          onError: () => {
            setDragError(
              `Couldn't give that visit to ${d.name} — it clashes with another visit or shift they already have.`,
            );
          },
        },
      );
    }

    window.addEventListener("pointermove", onCarerMove);
    window.addEventListener("pointerup", onCarerUp);
    return () => {
      window.removeEventListener("pointermove", onCarerMove);
      window.removeEventListener("pointerup", onCarerUp);
    };
  }, []);

  useEffect(() => {
    function onMove(e: PointerEvent) {
      const d = dragRef.current;
      if (!d) return;
      const dx = e.clientX - d.pointerStartX;
      const dy = e.clientY - d.pointerStartY;
      if (Math.abs(dx) > CLICK_THRESHOLD_PX || Math.abs(dy) > CLICK_THRESHOLD_PX) {
        d.moved = true;
      }

      if (d.mode === "move") {
        const duration = d.originalEnd - d.originalStart;
        const rawStart = d.originalStart + dx / PX_PER_MINUTE;
        const snapped = Math.round(rawStart / SNAP_MINUTES) * SNAP_MINUTES;
        d.currentStart = Math.max(0, Math.min(MINUTES_PER_DAY - duration, snapped));
        d.currentEnd = d.currentStart + duration;

        // Rows only mean "carer" in the carer view. In the client view a row is
        // a person receiving care, and dragging a visit onto a different client
        // would silently move someone else's care — so the row is pinned there.
        if (viewRef.current === "carer") {
          const rowTargets = rowTargetsRef.current;
          const rowDelta = Math.round(dy / ROW_HEIGHT);
          d.currentRowIndex = Math.max(0, Math.min(rowTargets.length - 1, d.originalRowIndex + rowDelta));
        }
      } else {
        const rawEnd = d.originalEnd + dx / PX_PER_MINUTE;
        const snapped = Math.round(rawEnd / SNAP_MINUTES) * SNAP_MINUTES;
        d.currentEnd = Math.max(d.originalStart + SNAP_MINUTES, Math.min(MINUTES_PER_DAY, snapped));
      }

      setDragPreview({ ...d });
    }

    function onUp() {
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;

      if (!d.moved) {
        // No meaningful movement — treat it as a click, same as before drag existed.
        setDragPreview(null);
        setEditingVisit(d.visit);
        return;
      }

      const rowTargets = rowTargetsRef.current;
      const patch =
        d.mode === "resize"
          ? { end_time: minutesToTimeString(d.currentEnd) }
          : {
              start_time: minutesToTimeString(d.currentStart),
              end_time: minutesToTimeString(d.currentEnd),
              // Only the carer view can reassign by dragging; see onMove above.
              ...(viewRef.current === "carer"
                ? { carer_id: rowTargets[d.currentRowIndex] ?? null }
                : {}),
            };

      setDragPreview(null);
      setDragError(null);
      rescheduleRef.current.mutate(
        { id: d.visit.id, ...patch },
        {
          onError: () => {
            setDragError("Couldn't reschedule that visit — the new slot conflicts with another visit for this carer.");
          },
        },
      );
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  useEffect(() => {
    if (!dragError) return;
    const timer = setTimeout(() => setDragError(null), 5000);
    return () => clearTimeout(timer);
  }, [dragError]);

  const draggingVisitId = dragPreview?.visit.id ?? null;

  /** Renders a row's visits, stacking any that overlap into lanes. */
  function renderRow(visits: Visit[], rowIndex: number) {
    const shown = visits.filter((v) => v.id !== draggingVisitId);
    const lanes = assignLanes(shown);
    return shown.map((v) => renderBlock(v, rowIndex, lanes.get(v.id)));
  }

  function renderBlock(visit: Visit, rowIndex: number, lane?: { index: number; count: number }) {
    const start = timeToMinutes(visit.start_time);
    const end = timeToMinutes(visit.end_time);
    const stacked = Boolean(lane && lane.count > 1);
    const laneHeight = stacked && lane ? (ROW_HEIGHT - 8) / lane.count : ROW_HEIGHT - 16;
    const band = timeBandFor(visit.start_time);
    const style = colourBy === "time" ? TIME_BAND_STYLE[band] : STATUS_STYLE[visit.status];
    const statusDot = colourBy === "time" ? STATUS_DOT[visit.status] : undefined;
    const carersRequired = visit.carers_required ?? 1;

    return (
      <div
        key={visit.id}
        role="button"
        tabIndex={0}
        data-visit-id={visit.id}
        data-carer-id={visit.carer_id ?? ""}
        onPointerDown={(e) => startDrag(e, visit, "move", rowIndex)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setEditingVisit(visit);
          }
        }}
        title={`${visit.service_user_name ?? "—"} with ${visit.carer_name ?? "Unassigned"} · ${visit.start_time}–${visit.end_time} · ${TIME_BAND_LABEL[band]} call · ${visit.status.replaceAll("_", " ")}${
          carersRequired > 1 ? ` · double-up, place ${visit.slot ?? 1} of ${carersRequired}` : ""
        }${visit.status === "cancelled" && visit.cancellation_reason ? ` · ${visit.cancellation_reason}` : ""} · drag to reschedule`}
        className={`group absolute flex ${stacked ? "" : "top-1/2 -translate-y-1/2"} cursor-grab items-center gap-1 overflow-hidden rounded-lg border px-2 text-left text-xs font-medium shadow-sm transition-colors duration-150 hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal active:cursor-grabbing ${style.bg} ${style.text} ${style.border} ${
          visit.status === "cancelled" ? "border-dashed line-through decoration-1 opacity-60" : ""
        } ${colourBy === "time" && visit.status === "missed" ? "ring-2 ring-coral" : ""} ${carerDrag ? "ring-2 ring-teal/50" : ""}`}
        style={{
          left: start * PX_PER_MINUTE,
          width: Math.max(24, (end - start) * PX_PER_MINUTE),
          height: stacked ? laneHeight - 2 : laneHeight,
          ...(stacked && lane ? { top: 4 + lane.index * laneHeight } : {}),
          touchAction: "none",
        }}
      >
        {/* Each row already names its own axis (the client in "By client",
            the carer in "By carer") — showing that same name again on every
            block is redundant at best and, for an unassigned visit, reads
            like the client was assigned to themselves. Show the *other*
            axis instead, so the block always tells you something the row
            header doesn't. */}
        {statusDot && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDot}`} aria-hidden />}
        <span className="truncate">
          {view === "client" ? (visit.carer_name ?? "Unassigned") : (visit.service_user_name ?? "—")}
        </span>
        {carersRequired > 1 && (
          <span className="ml-auto shrink-0 rounded bg-white/70 px-1 text-[10px] font-semibold text-ink" aria-label="Double-up call">
            {visit.slot ?? 1}/{carersRequired}
          </span>
        )}
        <div
          onPointerDown={(e) => startDrag(e, visit, "resize", rowIndex)}
          className="absolute right-0 top-0 h-full w-2 cursor-ew-resize bg-current opacity-0 group-hover:opacity-30"
          style={{ touchAction: "none" }}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Schedule"
        description={
          view === "client"
            ? "Every client's care for the day. Drag a carer from the Unassigned row onto a client to give them the work — drop on an existing visit to take it over, or on open time to book a new one."
            : "Every carer's visits for the day, laid out on a timeline. Drag a visit to reschedule it, drag its right edge to change its duration, or drag a carer from the panel below onto a visit to hand it to them."
        }
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDate((d) => addDays(d, -1))}
              className="flex h-9 w-9 items-center justify-center rounded-full text-inksoft transition-colors duration-150 hover:bg-paper hover:text-ink"
              aria-label="Previous day"
            >
              ‹
            </button>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-lg border border-line px-3 py-2 text-sm shadow-sm"
            />
            <button
              type="button"
              onClick={() => setDate((d) => addDays(d, 1))}
              className="flex h-9 w-9 items-center justify-center rounded-full text-inksoft transition-colors duration-150 hover:bg-paper hover:text-ink"
              aria-label="Next day"
            >
              ›
            </button>
            {!isToday && (
              <button
                type="button"
                onClick={() => setDate(todayIso())}
                className="rounded-full bg-tealtint px-3 py-1.5 text-xs font-semibold text-teal transition-colors duration-150 hover:bg-tealtint/80"
              >
                Today
              </button>
            )}
            <div className="flex shrink-0 rounded-full border border-line bg-white p-0.5 shadow-sm">
              {(["client", "carer"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setView(mode)}
                  aria-pressed={view === mode}
                  className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                    view === mode ? "bg-teal text-white" : "text-inksoft hover:text-ink"
                  }`}
                >
                  By {mode}
                </button>
              ))}
            </div>
            <Select
              value={branchId ?? ""}
              onChange={(e) => setBranchId(e.target.value ? Number(e.target.value) : null)}
              className="w-44"
            >
              <option value="">All Branches</option>
              {(branches?.data ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branchOptionLabel(branch)}
                </option>
              ))}
            </Select>
          </div>
        }
      />

      {dragError && (
        <div className="mb-4">
          <Alert tone="danger">{dragError}</Alert>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-white px-4 py-2.5">
        <div className="flex shrink-0 rounded-full border border-line bg-paper p-0.5">
          {(["time", "status"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setColourBy(mode)}
              aria-pressed={colourBy === mode}
              className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors duration-150 ${
                colourBy === mode ? "bg-white text-ink shadow-sm" : "text-inksoft hover:text-ink"
              }`}
            >
              {mode === "time" ? "Colour by time of day" : "Colour by status"}
            </button>
          ))}
        </div>
        {colourBy === "time" ? (
          <>
            {TIME_BANDS.map((band) => (
              <span key={band} className="flex items-center gap-1.5 text-xs text-inksoft">
                <span className={`h-2.5 w-2.5 rounded-full border ${TIME_BAND_STYLE[band].bg} ${TIME_BAND_STYLE[band].border}`} />
                {TIME_BAND_LABEL[band]}
                <span className="text-inksoft/70">{timeBandRange(band)}</span>
              </span>
            ))}
            <span className="flex items-center gap-3 text-xs text-inksoft">
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-amber" />in progress</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-lime" />completed</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-coral" />missed</span>
              <span className="line-through">cancelled</span>
            </span>
          </>
        ) : (
          LEGEND.map(({ status, label }) => (
            <span key={status} className="flex items-center gap-1.5 text-xs text-inksoft">
              <span className={`h-2.5 w-2.5 rounded-full ${STATUS_STYLE[status].bg} border ${STATUS_STYLE[status].border}`} />
              {label}
            </span>
          ))
        )}
        <span className="text-xs text-inksoft">
          <span className="rounded bg-paper px-1 font-semibold text-ink">1/2</span> double-up
        </span>
      </div>

      {view === "carer" && carersWithoutVisits.length > 0 && (
        <div className="mb-4 rounded-2xl border border-amber/30 bg-ambertint/30 px-4 py-3">
          <p className="mb-1 text-sm font-medium text-ink">
            {carersWithoutVisits.length} carer{carersWithoutVisits.length === 1 ? "" : "s"} with no visits on {date}
          </p>
          <p className="mb-2 text-xs text-inksoft">
            Drag one onto a visit to hand it to them, or click to book a new visit.
          </p>
          <div className="flex flex-wrap gap-2">
            {carersWithoutVisits.map((carer) => {
              const isCheckedIn = canViewLiveMap && checkedInUserIds.has(carer.user_id);
              return (
                <div key={carer.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onPointerDown={(e) => startCarerDrag(e, carer)}
                    onClick={() => {
                      // A drag that happened to finish on the chip also fires a click —
                      // don't let it open the modal on top of the assignment just made.
                      if (suppressChipClickRef.current) {
                        suppressChipClickRef.current = false;
                        return;
                      }
                      setAssigningCarer({ user_id: carer.user_id, name: carer.name });
                    }}
                    style={{ touchAction: "none" }}
                    className={`flex cursor-grab items-center gap-1.5 rounded-full border bg-white py-1 pl-3 pr-2 text-xs font-medium text-ink shadow-sm transition-colors duration-150 hover:border-teal hover:text-teal active:cursor-grabbing ${
                      carerDrag?.userId === carer.user_id ? "border-teal opacity-40" : "border-line"
                    }`}
                  >
                    {carer.name}
                    <span className="rounded-full bg-tealtint px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal">
                      Assign
                    </span>
                  </button>
                  {isCheckedIn && (
                    <button
                      type="button"
                      onClick={() => goToCarerLocation(carer.user_id)}
                      title={`${carer.name} is checked in — view their location on the Live Map`}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-lime/40 bg-limetint text-lime shadow-sm transition-colors duration-150 hover:bg-lime hover:text-white"
                    >
                      <span className="h-2 w-2 animate-pulse rounded-full bg-current" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Card className="overflow-hidden p-0">
        {/* Both axes scroll inside this one box, capped to a viewport-relative
            height — so scrolling through a long list of rows moves only the
            grid, not the header/date controls/legend above it. The hour
            header and name column stay `sticky` to *this* scroll container. */}
        <div ref={scrollContainerRef} className="max-h-[70vh] overflow-auto">
          <div className="relative" style={{ width: NAME_COLUMN_WIDTH + timelineWidth, minWidth: "100%" }}>
            {/* Hour header */}
            <div
              className="sticky top-0 z-20 flex border-b border-line bg-white"
              style={{ height: HEADER_HEIGHT }}
            >
              <div
                className="sticky left-0 z-20 shrink-0 border-r border-line bg-white"
                style={{ width: NAME_COLUMN_WIDTH }}
              />
              <div className="relative" style={{ width: timelineWidth }}>
                {HOURS.map((hour) => (
                  <div
                    key={hour}
                    className="absolute top-0 flex h-full items-center border-l border-line px-1.5 text-xs text-inksoft"
                    style={{ left: hour * 60 * PX_PER_MINUTE, width: 60 }}
                  >
                    {String(hour).padStart(2, "0")}:00
                  </div>
                ))}
              </div>
            </div>

            {view === "carer" && (<>
            {/* Unassigned row — always shown as a stable drop target for un-assigning a visit */}
            <div className="flex border-b border-line bg-ambertint/20">
              <div
                className="sticky left-0 z-10 flex shrink-0 items-center border-r border-line bg-ambertint/40 px-3 text-sm font-medium text-ink"
                style={{ width: NAME_COLUMN_WIDTH, height: ROW_HEIGHT }}
              >
                Unassigned
              </div>
              <div className="relative" style={{ width: timelineWidth, height: ROW_HEIGHT }}>
                {HOURS.map((hour) => (
                  <div
                    key={hour}
                    className="absolute top-0 h-full border-l border-line"
                    style={{ left: hour * 60 * PX_PER_MINUTE }}
                  />
                ))}
                {renderRow(unassignedVisits, 0)}
              </div>
            </div>

            {/* Carer rows */}
            {carers.map((carer, index) => (
              <div key={carer.id} className="flex border-b border-line last:border-b-0">
                <div
                  className="sticky left-0 z-10 flex shrink-0 items-center border-r border-line bg-white px-3 text-sm font-medium text-ink"
                  style={{ width: NAME_COLUMN_WIDTH, height: ROW_HEIGHT }}
                >
                  {canViewLiveMap && checkedInUserIds.has(carer.user_id) ? (
                    <button
                      type="button"
                      onClick={() => goToCarerLocation(carer.user_id)}
                      title={`${carer.name} is checked in — view their location on the Live Map`}
                      className="-ml-1 flex min-w-0 items-center gap-1.5 rounded-full py-0.5 pl-1 pr-2 transition-colors duration-150 hover:bg-limetint"
                    >
                      <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-lime" />
                      <span className="truncate">{carer.name}</span>
                    </button>
                  ) : (
                    <span className="truncate">{carer.name}</span>
                  )}
                </div>
                <div className="relative" style={{ width: timelineWidth, height: ROW_HEIGHT }}>
                  {HOURS.map((hour) => (
                    <div
                      key={hour}
                      className="absolute top-0 h-full border-l border-line"
                      style={{ left: hour * 60 * PX_PER_MINUTE }}
                    />
                  ))}
                  {isToday && (
                    <div
                      className="absolute top-0 z-10 h-full w-px bg-coral"
                      style={{ left: nowMinutes * PX_PER_MINUTE }}
                    />
                  )}
                  {renderRow(visitsByCarer.get(carer.user_id) ?? [], index + 1)}
                </div>
              </div>
            ))}

            {carers.length === 0 && (
              <div className="flex items-center justify-center py-12 text-sm text-inksoft">
                No carers to show for this branch.
              </div>
            )}
            </>)}

            {view === "client" && (<>
            {/* Client search — filters the rows below without touching who is in
                the Unassigned pool or what's already scheduled. This row has no
                hour-based content, so it must never scroll with the timeline.
                The background spans the full scrollable width for a clean edge,
                but the actual content sits in an inner `sticky` wrapper — a
                sticky element only has room to stick within its containing
                block, so it must stay narrower than the (very wide) row, or
                there's no slack for it to move and it just scrolls away. */}
            <div className="flex items-center border-b border-line bg-white">
              <div className="sticky left-0 z-10 flex items-center gap-3 px-3 py-2.5">
                <div style={{ width: NAME_COLUMN_WIDTH - 12 }}>
                  <FormField label="Search clients" htmlFor="schedule-client-search">
                    <Input
                      id="schedule-client-search"
                      type="search"
                      placeholder="Name"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                    />
                  </FormField>
                </div>
                {clientSearch && (
                  <span className="mt-5 whitespace-nowrap text-xs text-inksoft">
                    {visibleClients.length} of {clients.length} client{clients.length === 1 ? "" : "s"}
                  </span>
                )}
              </div>
            </div>

            {/* The carer pool. Every carer stays here all day — a carer covers
                several clients, so they have to remain draggable after the first.
                Same fix as the search row above: full-width background, but the
                sticky content wrapper stays narrower than the row so it actually
                has room to stick instead of scrolling away with the timeline. */}
            <div className="flex border-b-2 border-amber/40 bg-ambertint/20">
              <div
                className="sticky left-0 z-10 flex items-start"
                style={{
                  width: "fit-content",
                  maxWidth: scrollViewportWidth ? `${scrollViewportWidth}px` : undefined,
                }}
              >
                <div
                  className="flex shrink-0 items-start border-r border-line bg-ambertint/40 px-3 py-3 text-sm font-medium text-ink"
                  style={{ width: NAME_COLUMN_WIDTH }}
                >
                  Unassigned
                </div>
                <div className="flex flex-wrap items-start gap-2 p-3">
                  {carerPool.map((carer) => {
                    const load = loadByCarer.get(carer.user_id) ?? 0;
                    const isCheckedIn = canViewLiveMap && checkedInUserIds.has(carer.user_id);
                    return (
                      <div key={carer.id} className="flex items-center gap-1">
                        <button
                          type="button"
                          onPointerDown={(e) => startCarerDrag(e, carer)}
                          onClick={() => {
                            if (suppressChipClickRef.current) {
                              suppressChipClickRef.current = false;
                              return;
                            }
                            setAssigningCarer({ user_id: carer.user_id, name: carer.name });
                          }}
                          style={{ touchAction: "none" }}
                          title={`${carer.name} — ${load} visit${load === 1 ? "" : "s"} today. Drag onto a client to give them work, or click to book a visit.`}
                          className={`flex cursor-grab items-center gap-1.5 rounded-full border bg-white py-1 pl-3 pr-2 text-xs font-medium text-ink shadow-sm transition-colors duration-150 hover:border-teal hover:text-teal active:cursor-grabbing ${
                            carerDrag?.userId === carer.user_id ? "border-teal opacity-40" : "border-line"
                          }`}
                        >
                          {carer.name}
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                              load === 0 ? "bg-paper text-inksoft" : "bg-tealtint text-teal"
                            }`}
                          >
                            {load}
                          </span>
                        </button>
                        {isCheckedIn && (
                          <button
                            type="button"
                            onClick={() => goToCarerLocation(carer.user_id)}
                            title={`${carer.name} is checked in — view their location on the Live Map`}
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-lime/40 bg-limetint text-lime shadow-sm transition-colors duration-150 hover:bg-lime hover:text-white"
                          >
                            <span className="h-2 w-2 animate-pulse rounded-full bg-current" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {carerPool.length === 0 && (
                    <span className="text-xs text-inksoft">No carers available for this branch.</span>
                  )}
                </div>
              </div>
            </div>

            {/* Client rows */}
            {visibleClients.map((client, index) => {
              const clientVisits = visitsByClient.get(client.id) ?? [];
              const uncovered = clientVisits.length === 0;
              return (
                <div key={client.id} className="flex border-b border-line last:border-b-0">
                  <div
                    className={`sticky left-0 z-10 flex shrink-0 items-center justify-between gap-2 border-r border-line px-3 text-sm font-medium text-ink ${
                      uncovered ? "bg-coraltint/30" : "bg-white"
                    }`}
                    style={{ width: NAME_COLUMN_WIDTH, height: ROW_HEIGHT }}
                  >
                    <span className="truncate">
                      {client.first_name} {client.last_name}
                    </span>
                    {uncovered && (
                      <span className="shrink-0 rounded-full bg-coraltint px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-coral">
                        No care
                      </span>
                    )}
                  </div>
                  <div
                    className="relative"
                    data-service-user-id={client.id}
                    style={{ width: timelineWidth, height: ROW_HEIGHT }}
                  >
                    {HOURS.map((hour) => (
                      <div
                        key={hour}
                        className="absolute top-0 h-full border-l border-line"
                        style={{ left: hour * 60 * PX_PER_MINUTE }}
                      />
                    ))}
                    {isToday && (
                      <div
                        className="absolute top-0 z-10 h-full w-px bg-coral"
                        style={{ left: nowMinutes * PX_PER_MINUTE }}
                      />
                    )}
                    {renderRow(clientVisits, index + 1)}
                  </div>
                </div>
              );
            })}

            {clients.length === 0 && (
              <div className="flex items-center justify-center py-12 text-sm text-inksoft">
                No clients to show for this branch.
              </div>
            )}
            {clients.length > 0 && visibleClients.length === 0 && (
              <div className="flex items-center justify-center py-12 text-sm text-inksoft">
                No clients match &ldquo;{clientSearch}&rdquo;.
              </div>
            )}
            </>)}

            {/* Floating drag preview — rendered above everything so it can move across rows freely */}
            {dragPreview &&
              (() => {
                const d = dragPreview;
                const targetCarerId = rowTargets[d.currentRowIndex] ?? null;
                const style = STATUS_STYLE[d.visit.status];
                const conflict = d.moved && d.mode === "move" && hasConflict(targetCarerId, d.currentStart, d.currentEnd, d.visit.id);

                return (
                  <div
                    className={`pointer-events-none absolute z-30 flex items-center overflow-hidden rounded-lg border-2 px-2 text-left text-xs font-semibold shadow-lg ${
                      conflict ? "border-coral bg-coraltint text-coral" : `${style.bg} ${style.text} ${style.border}`
                    }`}
                    style={{
                      top: HEADER_HEIGHT + d.currentRowIndex * ROW_HEIGHT + 8,
                      left: NAME_COLUMN_WIDTH + d.currentStart * PX_PER_MINUTE,
                      width: Math.max(24, (d.currentEnd - d.currentStart) * PX_PER_MINUTE),
                      height: ROW_HEIGHT - 16,
                    }}
                  >
                    <span className="truncate">
                      {d.visit.service_user_name ?? "—"} · {minutesToTimeString(d.currentStart)}–
                      {minutesToTimeString(d.currentEnd)}
                      {conflict ? " ⚠" : ""}
                    </span>
                  </div>
                );
              })()}
          </div>
        </div>
      </Card>

      <EditVisitModal visit={editingVisit} onClose={() => setEditingVisit(null)} />
      {carerDrag?.moved &&
        createPortal(
          // Rendered straight onto <body> rather than in normal flow: this page
          // sits inside layout containers with their own scroll (the app shell's
          // <main>, this grid's own scroll box), and a `position: fixed`
          // descendant of a scrolling container is exactly the case several
          // mobile browsers (notably iOS Safari) get wrong — the "fixed" element
          // drifts with the container's scroll instead of staying pinned to the
          // pointer, which is what made this ghost chip land somewhere other
          // than where you were actually dragging. A portal keeps it a sibling
          // of the scrolling containers in the DOM, not a descendant of any of
          // them, so that bug class can't apply.
          <div
            className="pointer-events-none fixed z-[100] flex items-center gap-1.5 rounded-full border border-teal bg-white py-1 pl-3 pr-2 text-xs font-medium text-ink shadow-lg"
            style={{ left: carerDrag.x + 12, top: carerDrag.y + 12 }}
          >
            {carerDrag.name}
            <span className="rounded-full bg-tealtint px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal">
              Drop on a visit
            </span>
          </div>,
          document.body,
        )}

      <AssignTaskModal carer={assigningCarer} date={date} onClose={() => setAssigningCarer(null)} />
      <AssignTaskModal
        carer={assignDraft?.carer ?? null}
        date={date}
        serviceUserId={assignDraft?.serviceUserId}
        startTime={assignDraft?.startTime}
        onClose={() => setAssignDraft(null)}
      />
    </div>
  );
}
