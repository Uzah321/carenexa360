import { Ban, CalendarDays, CircleCheck, CircleX, Eye, OctagonAlert, Pencil, Pill, TriangleAlert, UserPlus, UserRoundPen, UserX, Users } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, ConfirmDialog } from "../../../design-system";
import { ACCESS, deliversVisits } from "../../../lib/access";
import { useAuth } from "../../../lib/auth-context";
import { addDays, todayIso } from "../../../lib/dates";
import { tenantMinutesNow } from "../../../lib/preferences";
import type { Visit } from "../../../lib/types";
import { useBranches } from "../../organization/api";
import { useServiceUsers } from "../../service-users/api";
import { useStaff } from "../../staff/api";
import { useLiveMap } from "../../tracking/api";
import { useRescheduleVisit, useScheduleVisits, type RescheduleVisitInput } from "../api";
import { AssignTaskModal } from "../components/AssignTaskModal";
import { CancelVisitModal } from "../components/CancelVisitModal";
import { EditVisitModal } from "../components/EditVisitModal";
import { DayView } from "../schedule/DayView";
import { findIssues } from "../schedule/issues";
import { ZOOM_PX_PER_HOUR, useScheduleDisplay } from "../schedule/prefs";
import { ReassignVisitModal } from "../schedule/ReassignVisitModal";
import { RowsToolbar, type RowFilter, type RowSort } from "../schedule/RowsToolbar";
import { ColourKey, ScheduleToolbar } from "../schedule/ScheduleToolbar";
import { bookedMinutes, formatLongDate, formatWeekRange, weekDays, weekStart } from "../schedule/time";
import type { CarerChip, CarerRef, ScheduleRow } from "../schedule/types";
import { VisitMenu, type VisitMenuAction } from "../schedule/VisitMenu";
import { WeekView } from "../schedule/WeekView";

function errorMessage(err: unknown, fallback: string): string {
  const response = (err as { response?: { data?: { errors?: Record<string, string[]>; message?: string } } }).response;
  const detail = response?.data?.errors ? Object.values(response.data.errors).flat().join(" ") : response?.data?.message;
  return detail ? `${fallback} ${detail}` : fallback;
}

/** The roster fills the window below the toolbar, so its panes scroll — not the page. */
function useFillHeight(ref: RefObject<HTMLDivElement | null>, watch: RefObject<HTMLDivElement | null>): number | null {
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    function measure() {
      const el = ref.current;
      if (!el) return;
      setHeight(Math.max(480, Math.floor(window.innerHeight - el.getBoundingClientRect().top - 16)));
    }
    measure();
    window.addEventListener("resize", measure);
    // The toolbar wraps onto more lines on narrow screens, which moves the roster down.
    const observer = new ResizeObserver(measure);
    if (watch.current) observer.observe(watch.current);
    return () => {
      window.removeEventListener("resize", measure);
      observer.disconnect();
    };
  }, [ref, watch]);
  return height;
}

function groupBy<K>(visits: Visit[], key: (visit: Visit) => K | null): Map<K, Visit[]> {
  const map = new Map<K, Visit[]>();
  for (const visit of visits) {
    const k = key(visit);
    if (k === null) continue;
    const list = map.get(k);
    if (list) list.push(visit);
    else map.set(k, [visit]);
  }
  return map;
}

const isActive = (visit: Visit) => visit.status !== "cancelled";

/** Visits that can still be handed to someone else or called off. */
const isOpen = (visit: Visit) => visit.status === "scheduled" || visit.status === "missed";

export function SchedulePage() {
  const { user, hasAnyRole } = useAuth();
  const navigate = useNavigate();
  const canSchedule = hasAnyRole(ACCESS.SCHEDULING);
  // The Live Map is open to fewer roles than the Schedule: only offer the jump to those who can land on it.
  const canViewLiveMap = hasAnyRole(ACCESS.OPERATIONS_DASHBOARD);

  const [display, updateDisplay] = useScheduleDisplay();
  const [date, setDate] = useState(todayIso);
  const [branchId, setBranchId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [unassignedSearch, setUnassignedSearch] = useState("");
  const [sort, setSort] = useState<RowSort>("name");
  const [filter, setFilter] = useState<RowFilter>("all");
  const [checkedInOnly, setCheckedInOnly] = useState(false);
  const [focusClient, setFocusClient] = useState<{ id: number; name: string } | null>(null);

  const [menu, setMenu] = useState<{ visit: Visit; x: number; y: number } | null>(null);
  const [editingVisit, setEditingVisit] = useState<Visit | null>(null);
  const [reassigning, setReassigning] = useState<Visit | null>(null);
  const [unassigning, setUnassigning] = useState<Visit | null>(null);
  const [unassignError, setUnassignError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<Visit | null>(null);
  const [booking, setBooking] = useState<{
    carer: CarerRef;
    date: string;
    serviceUserId?: number;
    startTime?: string;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<number | null>(null);

  const today = todayIso();
  const [nowMinutes, setNowMinutes] = useState(tenantMinutesNow);
  useEffect(() => {
    const timer = window.setInterval(() => setNowMinutes(tenantMinutesNow()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const isWeek = display.mode === "week";
  const from = isWeek ? weekStart(date) : date;
  const to = isWeek ? addDays(from, 6) : date;
  const days = useMemo(() => (isWeek ? weekDays(from) : [from]), [isWeek, from]);
  const isToday = !isWeek && date === today;
  const isCurrent = isWeek ? from === weekStart(today) : isToday;
  const canFilterCheckedIn = canViewLiveMap && days.includes(today);

  // ── Data ──────────────────────────────────────────────────────────────────
  const visitsQuery = useScheduleVisits(from, to);
  const { data: branchesData } = useBranches(user?.tenant_id ?? 0);
  const { data: staffData } = useStaff(1, 500);
  const { data: clientsData } = useServiceUsers(1, { status: "active", perPage: 200 });
  const { data: liveMap } = useLiveMap(branchId, canViewLiveMap);
  const { mutate: reschedule, isPending: isRescheduling } = useRescheduleVisit();

  // While another range loads, the previous one's data is still in the cache:
  // never show it under the wrong dates.
  const isLoading = visitsQuery.isLoading || visitsQuery.isPlaceholderData;
  const allVisits = useMemo(
    () => (visitsQuery.data ?? []).filter((v) => v.visit_date >= from && v.visit_date <= to),
    [visitsQuery.data, from, to],
  );
  const visits = useMemo(
    () => (display.showCancelled ? allVisits : allVisits.filter(isActive)),
    [allVisits, display.showCancelled],
  );

  const staff = useMemo(() => staffData?.data ?? [], [staffData]);
  const clients = useMemo(() => clientsData?.data ?? [], [clientsData]);
  const branches = useMemo(() => branchesData?.data ?? [], [branchesData]);

  const carerNames = useMemo(() => {
    const names = new Map<number, string>();
    for (const s of staff) names.set(s.user_id, s.name);
    for (const v of allVisits) if (v.carer_id !== null && v.carer_name && !names.has(v.carer_id)) names.set(v.carer_id, v.carer_name);
    return names;
  }, [staff, allVisits]);
  const skillsByCarer = useMemo(() => new Map(staff.map((s) => [s.user_id, s.skills ?? []])), [staff]);
  const checkedIn = useMemo(
    () => new Set((liveMap?.carers ?? []).filter((c) => c.is_checked_in).map((c) => c.user_id)),
    [liveMap],
  );
  const clientBranch = useMemo(() => new Map(clients.map((c) => [c.id, c.branch_id])), [clients]);

  const issues = useMemo(
    () => findIssues(allVisits, skillsByCarer, today, nowMinutes),
    [allVisits, skillsByCarer, today, nowMinutes],
  );

  const visitsByCarer = useMemo(() => groupBy(visits, (v) => v.carer_id), [visits]);
  const activeByCarer = useMemo(() => groupBy(allVisits.filter(isActive), (v) => v.carer_id), [allVisits]);
  const visitsByClient = useMemo(() => groupBy(visits, (v) => v.service_user_id), [visits]);

  // ── Rows ──────────────────────────────────────────────────────────────────
  // A visit must never be invisible: anyone holding a call keeps a row, even
  // if their role doesn't normally deliver visits, they've been made inactive,
  // or they're missing from the staff directory altogether.
  const carerRows = useMemo<ScheduleRow[]>(() => {
    const rows: ScheduleRow[] = [];
    const seen = new Set<number>();
    for (const s of staff) {
      const theirs = visitsByCarer.get(s.user_id) ?? [];
      if (branchId !== null && s.branch_id !== branchId) continue;
      if (theirs.length === 0 && (s.employment_status === "inactive" || !deliversVisits(s.roles))) continue;
      seen.add(s.user_id);
      rows.push({
        key: `carer:${s.user_id}`,
        kind: "carer",
        id: s.user_id,
        name: s.name,
        visits: theirs,
        minutes: bookedMinutes(theirs),
        checkedIn: checkedIn.has(s.user_id),
        note:
          s.employment_status === "on_leave" ? "On leave" : s.employment_status === "inactive" ? "Inactive" : undefined,
      });
    }
    if (branchId === null) {
      for (const [carerId, theirs] of visitsByCarer) {
        if (seen.has(carerId)) continue;
        rows.push({
          key: `carer:${carerId}`,
          kind: "carer",
          id: carerId,
          name: carerNames.get(carerId) ?? `Carer #${carerId}`,
          visits: theirs,
          minutes: bookedMinutes(theirs),
          checkedIn: checkedIn.has(carerId),
          note: "Not in the staff directory",
        });
      }
    }
    return rows;
  }, [staff, visitsByCarer, branchId, checkedIn, carerNames]);

  const clientRows = useMemo<ScheduleRow[]>(() => {
    const rows: ScheduleRow[] = [];
    const seen = new Set<number>();
    const row = (id: number, name: string, sortKey: string): ScheduleRow => {
      const theirs = visitsByClient.get(id) ?? [];
      return {
        key: `client:${id}`,
        kind: "client",
        id,
        name,
        sortKey,
        visits: theirs,
        minutes: bookedMinutes(theirs),
        uncovered: !theirs.some(isActive),
      };
    };
    for (const c of clients) {
      if (branchId !== null && c.branch_id !== branchId) continue;
      seen.add(c.id);
      rows.push(row(c.id, `${c.first_name} ${c.last_name}`, `${c.last_name} ${c.first_name}`));
    }
    // Clients beyond the first 200, or no longer active, who still have calls booked.
    if (branchId === null) {
      for (const [clientId, theirs] of visitsByClient) {
        if (seen.has(clientId)) continue;
        const name = theirs[0]?.service_user_name ?? `Client #${clientId}`;
        rows.push(row(clientId, name, name.split(" ").reverse().join(" ")));
      }
    }
    return rows;
  }, [clients, visitsByClient, branchId]);

  const baseRows = display.view === "carer" ? carerRows : clientRows;
  const focusId = display.view === "client" ? (focusClient?.id ?? null) : null;

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = baseRows.filter((r) => {
      if (focusId !== null && r.id !== focusId) return false;
      if (q && !r.name.toLowerCase().includes(q)) return false;
      const booked = r.visits.some(isActive);
      if (filter === "booked" && !booked) return false;
      if (filter === "free" && booked) return false;
      if (r.kind === "carer" && checkedInOnly && canFilterCheckedIn && !r.checkedIn) return false;
      return true;
    });
    const first = (r: ScheduleRow) =>
      r.visits
        .filter(isActive)
        .map((v) => `${v.visit_date} ${v.start_time}`)
        .sort()[0] ?? "~";
    const byName = (a: ScheduleRow, b: ScheduleRow) => (a.sortKey ?? a.name).localeCompare(b.sortKey ?? b.name);
    return [...filtered].sort((a, b) => {
      switch (sort) {
        case "most":
          return b.minutes - a.minutes || byName(a, b);
        case "least":
          return a.minutes - b.minutes || byName(a, b);
        case "earliest":
          return first(a).localeCompare(first(b)) || byName(a, b);
        default:
          return byName(a, b);
      }
    });
  }, [baseRows, focusId, search, filter, checkedInOnly, canFilterCheckedIn, sort]);

  const unassignedAll = useMemo(
    () =>
      visits.filter(
        (v) => v.carer_id === null && (branchId === null || clientBranch.get(v.service_user_id) === branchId),
      ),
    [visits, branchId, clientBranch],
  );
  const unassignedSummary = useMemo(() => {
    const active = unassignedAll.filter(isActive);
    return { count: active.length, minutes: bookedMinutes(active) };
  }, [unassignedAll]);
  const unassigned = useMemo(() => {
    const q = unassignedSearch.trim().toLowerCase();
    return q ? unassignedAll.filter((v) => (v.service_user_name ?? "").toLowerCase().includes(q)) : unassignedAll;
  }, [unassignedAll, unassignedSearch]);

  const visitCarers = useMemo(
    () =>
      staff
        .filter((s) => s.employment_status !== "inactive" && deliversVisits(s.roles))
        .filter((s) => branchId === null || s.branch_id === branchId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [staff, branchId],
  );
  const carerPool = useMemo<CarerChip[]>(
    () =>
      visitCarers.map((s) => ({
        user_id: s.user_id,
        name: s.name,
        load: activeByCarer.get(s.user_id)?.length ?? 0,
        checkedIn: checkedIn.has(s.user_id),
      })),
    [visitCarers, activeByCarer, checkedIn],
  );

  // ── Actions ───────────────────────────────────────────────────────────────
  const handleReschedule = useCallback(
    (input: RescheduleVisitInput, failMessage: string) => {
      setActionError(null);
      reschedule(input, { onError: (err) => setActionError(errorMessage(err, failMessage)) });
    },
    [reschedule],
  );
  const handleOpenMenu = useCallback((visit: Visit, x: number, y: number) => setMenu({ visit, x, y }), []);
  const closeMenu = useCallback(() => setMenu(null), []);
  const handleBook = useCallback(
    (carer: CarerRef, startTime?: string, serviceUserId?: number, bookDate?: string) =>
      setBooking({ carer, date: bookDate ?? date, startTime, serviceUserId }),
    [date],
  );
  const handleCarerLocation = useCallback((userId: number) => navigate(`/live-map?carer=${userId}`), [navigate]);
  const handlePaneHeight = useCallback((unassignedHeight: number) => updateDisplay({ unassignedHeight }), [updateDisplay]);

  const openClientCalendar = useCallback(
    (visit: Visit) => {
      updateDisplay({ mode: "week", view: "client" });
      setFocusClient({ id: visit.service_user_id, name: visit.service_user_name ?? "This client" });
      setDate(visit.visit_date);
      setSearch("");
      setFilter("all");
    },
    [updateDisplay],
  );

  const resetRowFilters = useCallback(() => {
    setSearch("");
    setFilter("all");
    setCheckedInOnly(false);
  }, []);

  // A conflict picked from the list: make sure nothing hides its card, then bring it into view.
  const selectIssue = useCallback(
    (visitId: number) => {
      const visit = allVisits.find((v) => v.id === visitId);
      if (!visit) return;
      resetRowFilters();
      setUnassignedSearch("");
      setBranchId(null);
      if (!isActive(visit) && !display.showCancelled) updateDisplay({ showCancelled: true });
      if (focusClient && focusClient.id !== visit.service_user_id) setFocusClient(null);
      setHighlight(visitId);
    },
    [allVisits, resetRowFilters, display.showCancelled, updateDisplay, focusClient],
  );

  useEffect(() => {
    if (highlight === null) return;
    const frame = window.requestAnimationFrame(() => {
      document
        .querySelector(`[data-visit-id="${highlight}"]`)
        ?.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
    });
    const timer = window.setTimeout(() => setHighlight(null), 2500);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [highlight]);

  useEffect(() => {
    if (!actionError) return;
    const timer = window.setTimeout(() => setActionError(null), 7000);
    return () => window.clearTimeout(timer);
  }, [actionError]);

  const menuActions = useMemo<VisitMenuAction[]>(() => {
    if (!menu) return [];
    const visit = menu.visit;
    const actions: VisitMenuAction[] = [
      { key: "view", label: "View visit", icon: Eye, onSelect: () => navigate(`/visits/${visit.id}`) },
    ];
    if (canSchedule && isOpen(visit)) {
      actions.push({
        key: "reassign",
        label: visit.carer_id ? "Reassign" : "Assign a carer",
        icon: visit.carer_id ? UserRoundPen : UserPlus,
        onSelect: () => setReassigning(visit),
      });
    }
    if (canSchedule) actions.push({ key: "edit", label: "Edit visit", icon: Pencil, onSelect: () => setEditingVisit(visit) });
    actions.push({ key: "calendar", label: "Go to client calendar", icon: CalendarDays, onSelect: () => openClientCalendar(visit) });
    if (canSchedule && isOpen(visit) && visit.carer_id !== null) {
      actions.push({ key: "unassign", label: "Unassign", icon: UserX, tone: "danger", onSelect: () => setUnassigning(visit) });
    }
    if (canSchedule && isOpen(visit)) {
      actions.push({ key: "cancel", label: "Cancel visit", icon: Ban, tone: "danger", onSelect: () => setCancelling(visit) });
    }
    return actions;
  }, [menu, canSchedule, navigate, openClientCalendar]);

  // ── Layout ────────────────────────────────────────────────────────────────
  const toolbarRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const shellHeight = useFillHeight(shellRef, toolbarRef);

  const noun = display.view === "carer" ? "carers" : "clients";
  const emptyMessage =
    baseRows.length === 0
      ? `No ${noun} to show${branchId !== null ? " for this branch" : ""}.`
      : `No ${noun} match the search or filters.`;

  const rowsToolbar = (
    <RowsToolbar
      view={display.view}
      search={search}
      onSearch={setSearch}
      sort={sort}
      onSort={setSort}
      filter={filter}
      onFilter={setFilter}
      checkedInOnly={checkedInOnly}
      onCheckedInOnly={setCheckedInOnly}
      canFilterCheckedIn={canFilterCheckedIn}
      shown={rows.length}
      total={focusId !== null ? 1 : baseRows.length}
      onReset={resetRowFilters}
      focusName={focusId !== null ? (focusClient?.name ?? null) : null}
      onClearFocus={() => setFocusClient(null)}
      issues={issues}
      onSelectIssue={selectIssue}
    />
  );

  const step = isWeek ? 7 : 1;

  return (
    <div className="flex flex-col gap-3">
      <div ref={toolbarRef}>
        <ScheduleToolbar
          display={display}
          onDisplay={updateDisplay}
          dateLabel={isWeek ? formatWeekRange(from, to) : formatLongDate(date)}
          date={date}
          onDate={setDate}
          onPrev={() => setDate((d) => addDays(d, -step))}
          onNext={() => setDate((d) => addDays(d, step))}
          onToday={() => setDate(todayIso())}
          isCurrent={isCurrent}
          branches={branches}
          branchId={branchId}
          onBranch={setBranchId}
          isFetching={visitsQuery.isFetching}
        />
      </div>

      <div
        ref={shellRef}
        className="flex min-h-[480px] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-sm"
        style={{ height: shellHeight ?? undefined }}
      >
        {visitsQuery.isError ? (
          <div className="p-4">
            <Alert tone="danger">Couldn&rsquo;t load the schedule. Check your connection and try again.</Alert>
          </div>
        ) : isWeek ? (
          <WeekView
            days={days}
            today={today}
            view={display.view}
            colourBy={display.colourBy}
            rows={rows}
            rowsToolbar={rowsToolbar}
            emptyMessage={emptyMessage}
            unassigned={unassigned}
            carerNames={carerNames}
            issuesByVisit={issues.byVisit}
            highlightVisitId={highlight}
            isLoading={isLoading}
            canSchedule={canSchedule}
            canViewLiveMap={canViewLiveMap}
            onCarerLocation={handleCarerLocation}
            onReschedule={handleReschedule}
            onOpenMenu={handleOpenMenu}
            onBook={handleBook}
            onPickDay={(day) => {
              setDate(day);
              updateDisplay({ mode: "day" });
            }}
          />
        ) : (
          <DayView
            date={date}
            isToday={isToday}
            nowMinutes={nowMinutes}
            view={display.view}
            pxPerMinute={ZOOM_PX_PER_HOUR[display.zoom] / 60}
            colourBy={display.colourBy}
            rows={rows}
            rowsToolbar={rowsToolbar}
            emptyMessage={emptyMessage}
            unassigned={unassigned}
            unassignedSummary={unassignedSummary}
            unassignedSearch={unassignedSearch}
            onUnassignedSearch={setUnassignedSearch}
            carerPool={carerPool}
            carerVisits={activeByCarer}
            carerNames={carerNames}
            issuesByVisit={issues.byVisit}
            highlightVisitId={highlight}
            paneHeight={display.unassignedHeight}
            onPaneHeight={handlePaneHeight}
            isLoading={isLoading}
            canSchedule={canSchedule}
            canViewLiveMap={canViewLiveMap}
            onCarerLocation={handleCarerLocation}
            onReschedule={handleReschedule}
            onOpenMenu={handleOpenMenu}
            onBook={handleBook}
          />
        )}

        {/* The key is also under Display options, so small screens keep the room for the roster. */}
        <div className="hidden shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-line bg-paper/60 px-3 py-1.5 text-xs text-inksoft md:flex">
          <ColourKey colourBy={display.colourBy} showRanges={false} />
          <span className="hidden h-3 w-px bg-line md:block" aria-hidden />
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber" />In progress</span>
          <span className="flex items-center gap-1"><CircleCheck className="h-3 w-3 text-lime" aria-hidden />Completed</span>
          <span className="flex items-center gap-1"><CircleX className="h-3 w-3 text-coral" aria-hidden />Missed</span>
          <span className="flex items-center gap-1"><Ban className="h-3 w-3" aria-hidden />Cancelled</span>
          <span className="flex items-center gap-1"><Users className="h-3 w-3" aria-hidden />Double-up</span>
          <span className="flex items-center gap-1"><Pill className="h-3 w-3" aria-hidden />Medication</span>
          <span className="flex items-center gap-1"><OctagonAlert className="h-3 w-3 text-coral" aria-hidden />Problem</span>
          <span className="flex items-center gap-1"><TriangleAlert className="h-3 w-3 text-amber" aria-hidden />Warning</span>
        </div>
      </div>

      {menu && <VisitMenu visit={menu.visit} x={menu.x} y={menu.y} actions={menuActions} onClose={closeMenu} />}

      {actionError && (
        <div role="alert" className="fixed bottom-4 left-1/2 z-[95] w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 shadow-lg">
          <Alert tone="danger">{actionError}</Alert>
        </div>
      )}

      <EditVisitModal visit={editingVisit} onClose={() => setEditingVisit(null)} />
      <ReassignVisitModal
        visit={reassigning}
        carers={visitCarers}
        visitsByCarer={activeByCarer}
        onClose={() => setReassigning(null)}
      />
      <CancelVisitModal visit={cancelling} onClose={() => setCancelling(null)} />
      <ConfirmDialog
        isOpen={unassigning !== null}
        title="Unassign this visit?"
        message={
          unassigning
            ? `${unassigning.carer_name ?? "The carer"} will be taken off ${unassigning.service_user_name ?? "the client"}'s visit on ${formatLongDate(unassigning.visit_date)}, ${unassigning.start_time}–${unassigning.end_time}. It moves to unassigned visits so someone else can take it.`
            : ""
        }
        confirmLabel="Unassign"
        tone="danger"
        isLoading={isRescheduling && unassigning !== null}
        error={unassignError}
        onCancel={() => {
          setUnassigning(null);
          setUnassignError(null);
        }}
        onConfirm={() => {
          if (!unassigning) return;
          setUnassignError(null);
          reschedule(
            { id: unassigning.id, carer_id: null },
            {
              onSuccess: () => setUnassigning(null),
              onError: (err) => setUnassignError(errorMessage(err, "Couldn't unassign the visit.")),
            },
          );
        }}
      />
      <AssignTaskModal
        carer={booking?.carer ?? null}
        date={booking?.date ?? date}
        serviceUserId={booking?.serviceUserId}
        startTime={booking?.startTime}
        onClose={() => setBooking(null)}
      />
    </div>
  );
}
