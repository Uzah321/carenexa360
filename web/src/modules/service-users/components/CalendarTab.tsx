import { ChevronLeft, ChevronRight, Plus, Users } from "lucide-react";
import { useState } from "react";
import { Alert, Button, Card, CardBody, CardHeader, DataTable, FormField, Pagination, RowActionsMenu, Select, StatusBadge, type Column } from "../../../design-system";
import { ACCESS } from "../../../lib/access";
import { apiErrorMessage } from "../../../lib/api-error";
import { useAuth } from "../../../lib/auth-context";
import { addDays, addMonths, todayIso } from "../../../lib/dates";
import { VISIT_STATUSES, type ServiceUser, type Visit, type VisitStatus } from "../../../lib/types";
import { useClientCalendar, useClientVisits } from "../../visits/api";
import { CancelVisitModal } from "../../visits/components/CancelVisitModal";
import { EditVisitModal } from "../../visits/components/EditVisitModal";
import { ScheduleVisitsModal } from "../../visits/components/ScheduleVisitsModal";
import { VisitSummaryModal } from "../../visits/components/VisitSummaryModal";
import { cardTone, STATUS_LABEL, STATUS_TONE, TOOLBAR_BUTTON, VISIT_BADGE_TONE } from "../../visits/schedule/styles";
import { dayHeading, formatLongDate, formatWeekRange, weekDays, weekStart } from "../../visits/schedule/time";
import { visitStaffSummary } from "../../visits/visitStaff";

type View = "month" | "week" | "upcoming" | "history";

const VIEWS: { key: View; label: string }[] = [
  { key: "month", label: "Month" },
  { key: "week", label: "Week" },
  { key: "upcoming", label: "Upcoming" },
  { key: "history", label: "History" },
];

/** How many visits a day shows in the month before "+2 more". */
const VISITS_PER_DAY = 3;

/**
 * The client's own calendar and visit history. These are the same visits
 * the main Schedule shows, narrowed to one client, so a change made in
 * either place is in both.
 */
export function CalendarTab({ serviceUser }: { serviceUser: ServiceUser }) {
  const canSchedule = useAuth().hasAnyRole(ACCESS.SCHEDULING);
  const [view, setView] = useState<View>("month");
  const [anchor, setAnchor] = useState(todayIso);
  // "" books on today; a date books on that day; null is closed.
  const [booking, setBooking] = useState<string | null>(null);
  const [open, setOpen] = useState<Visit | null>(null);
  const [editing, setEditing] = useState<Visit | null>(null);
  const [cancelling, setCancelling] = useState<Visit | null>(null);

  const isCalendar = view === "month" || view === "week";

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span>Calendar</span>
            <p className="mt-0.5 text-xs text-inksoft">{serviceUser.first_name}'s visits. The same visits are on the main Schedule.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="View" className="flex overflow-hidden rounded-lg border border-line shadow-sm">
              {VIEWS.map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={view === key}
                  onClick={() => setView(key)}
                  className={`h-9 border-l border-line px-3 text-sm font-medium transition-colors first:border-l-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal focus-visible:ring-inset ${
                    view === key ? "bg-teal text-white" : "bg-white text-ink hover:bg-paper"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {canSchedule && (
              <Button onClick={() => setBooking("")}>
                <Plus className="size-4" aria-hidden /> Schedule visits
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardBody>
        {isCalendar ? (
          <CalendarGrid
            serviceUserId={serviceUser.id}
            view={view}
            anchor={anchor}
            onAnchor={setAnchor}
            onOpenVisit={setOpen}
            onBook={canSchedule ? setBooking : undefined}
            onOpenWeek={(date) => {
              setAnchor(date);
              setView("week");
            }}
          />
        ) : (
          <VisitList
            key={view}
            serviceUserId={serviceUser.id}
            view={view}
            canSchedule={canSchedule}
            onOpen={setOpen}
            onEdit={setEditing}
            onCancel={setCancelling}
          />
        )}
      </CardBody>

      {booking !== null && <ScheduleVisitsModal serviceUser={serviceUser} date={booking || undefined} onClose={() => setBooking(null)} />}
      {open && (
        <VisitSummaryModal
          visit={open}
          serviceUser={serviceUser}
          canSchedule={canSchedule}
          onClose={() => setOpen(null)}
          onEdit={() => {
            setEditing(open);
            setOpen(null);
          }}
          onCancel={() => {
            setCancelling(open);
            setOpen(null);
          }}
        />
      )}
      <EditVisitModal visit={editing} onClose={() => setEditing(null)} />
      <CancelVisitModal visit={cancelling} onClose={() => setCancelling(null)} />
    </Card>
  );
}

function monthWeeks(anchor: string): string[][] {
  const first = `${anchor.slice(0, 8)}01`;
  const lastDay = addDays(addMonths(first, 1), -1);
  const weeks: string[][] = [];
  for (let monday = weekStart(first); monday <= lastDay; monday = addDays(monday, 7)) weeks.push(weekDays(monday));
  return weeks;
}

function CalendarGrid({
  serviceUserId,
  view,
  anchor,
  onAnchor,
  onOpenVisit,
  onBook,
  onOpenWeek,
}: {
  serviceUserId: number;
  view: "month" | "week";
  anchor: string;
  onAnchor: (date: string) => void;
  onOpenVisit: (visit: Visit) => void;
  /** Missing for someone who can look but not plan. */
  onBook?: (date: string) => void;
  onOpenWeek: (date: string) => void;
}) {
  const isMonth = view === "month";
  const weeks = isMonth ? monthWeeks(anchor) : [weekDays(weekStart(anchor))];
  const from = weeks[0][0];
  const to = weeks[weeks.length - 1][6];
  const { data, isLoading, error } = useClientCalendar(serviceUserId, from, to);

  const today = todayIso();
  const month = anchor.slice(0, 7);
  const byDay = new Map<string, Visit[]>();
  for (const visit of data ?? []) byDay.set(visit.visit_date, [...(byDay.get(visit.visit_date) ?? []), visit]);
  const heading = isMonth
    ? new Date(`${month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" })
    : formatWeekRange(from, to);
  const step = (direction: 1 | -1) => onAnchor(isMonth ? addMonths(`${month}-01`, direction) : addDays(anchor, direction * 7));
  const unit = isMonth ? "month" : "week";

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className={`${TOOLBAR_BUTTON} px-2`} aria-label={`Previous ${unit}`} onClick={() => step(-1)}>
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <button type="button" className={TOOLBAR_BUTTON} onClick={() => onAnchor(today)}>
          Today
        </button>
        <button type="button" className={`${TOOLBAR_BUTTON} px-2`} aria-label={`Next ${unit}`} onClick={() => step(1)}>
          <ChevronRight className="size-4" aria-hidden />
        </button>
        <h3 className="ml-1 font-display text-base font-semibold text-ink" aria-live="polite">
          {heading}
        </h3>
        <ul className="ml-auto hidden flex-wrap gap-x-3 gap-y-1 text-xs text-inksoft md:flex" aria-label="Colours">
          {VISIT_STATUSES.map((status) => (
            <li key={status} className="flex items-center gap-1.5">
              <span className={`size-3 rounded-sm ${STATUS_TONE[status].accent}`} aria-hidden />
              {STATUS_LABEL[status]}
            </li>
          ))}
        </ul>
      </div>

      {error && (
        <div className="mb-3">
          <Alert tone="danger">{apiErrorMessage(error, "Could not load the calendar. Please try again.")}</Alert>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-line">
        <div className="min-w-[46rem]" aria-busy={isLoading}>
          <div className="grid grid-cols-7 border-b border-line bg-paper">
            {weeks[0].map((date) => (
              <div key={date} className="border-l border-line px-2 py-1.5 text-xs font-semibold text-inksoft first:border-l-0">
                {dayHeading(date).weekday}
              </div>
            ))}
          </div>
          {weeks.map((days) => (
            <div key={days[0]} className="grid grid-cols-7 border-b border-line last:border-b-0">
              {days.map((date) => {
                const visits = byDay.get(date) ?? [];
                const shown = isMonth && visits.length > VISITS_PER_DAY ? visits.slice(0, VISITS_PER_DAY - 1) : visits;
                const isOutside = isMonth && date.slice(0, 7) !== month;
                return (
                  <div
                    key={date}
                    className={`group min-w-0 border-l border-line p-1 first:border-l-0 ${isMonth ? "min-h-28" : "min-h-72"} ${isOutside ? "bg-paper/60" : "bg-white"}`}
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <span
                        className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs tabular-nums ${
                          date === today ? "bg-teal font-semibold text-white" : isOutside ? "text-inksoft/60" : "text-ink"
                        }`}
                        aria-current={date === today ? "date" : undefined}
                      >
                        {dayHeading(date).day}
                      </span>
                      {onBook && (
                        <button
                          type="button"
                          aria-label={`Schedule a visit on ${formatLongDate(date)}`}
                          title="Schedule a visit"
                          onClick={() => onBook(date)}
                          className="rounded-lg p-0.5 text-inksoft opacity-0 transition-opacity group-hover:opacity-100 hover:bg-tealtint hover:text-teal focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
                        >
                          <Plus className="size-4" aria-hidden />
                        </button>
                      )}
                    </div>
                    <ul className="space-y-1">
                      {shown.map((visit) => (
                        <li key={visit.id}>
                          <CalendarEntry visit={visit} isCompact={isMonth} onOpen={() => onOpenVisit(visit)} />
                        </li>
                      ))}
                    </ul>
                    {shown.length < visits.length && (
                      <button type="button" className="mt-1 px-1 text-xs font-medium text-teal hover:text-teal/80" onClick={() => onOpenWeek(date)}>
                        +{visits.length - shown.length} more
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      {!isLoading && !error && (data ?? []).length === 0 && <p className="mt-3 text-sm text-inksoft">No visits this {unit}.</p>}
    </>
  );
}

function CalendarEntry({ visit, isCompact, onOpen }: { visit: Visit; isCompact: boolean; onOpen: () => void }) {
  const tone = cardTone(visit, "status");
  const staff = visitStaffSummary(visit);
  const title = visit.title ?? "Visit";

  return (
    <button
      type="button"
      onClick={onOpen}
      title={`${visit.start_time}–${visit.end_time} ${title}\n${staff}\n${STATUS_LABEL[visit.status]}`}
      aria-label={`${title}, ${formatLongDate(visit.visit_date)} ${visit.start_time} to ${visit.end_time}, ${staff}, ${STATUS_LABEL[visit.status]}`}
      className={`flex w-full min-w-0 overflow-hidden rounded-lg border text-left text-xs leading-tight transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal ${tone.bg} ${tone.border} ${tone.text}`}
    >
      <span className={`w-1 shrink-0 ${tone.accent}`} aria-hidden />
      <span className="min-w-0 flex-1 px-1.5 py-1">
        <span className={`block truncate font-semibold ${visit.status === "cancelled" ? "line-through" : ""}`}>
          <span className="tabular-nums">{isCompact ? visit.start_time : `${visit.start_time}–${visit.end_time}`}</span> {title}
        </span>
        <span className="mt-0.5 flex items-center gap-1 text-[11px] text-inksoft">
          {(visit.carers_required ?? 1) > 1 && <Users className="size-3 shrink-0" aria-hidden />}
          <span className="truncate">{staff}</span>
        </span>
        {!isCompact && visit.location && <span className="mt-0.5 block truncate text-[11px] text-inksoft">{visit.location}</span>}
      </span>
    </button>
  );
}

/** Statuses each list can be narrowed to. */
const FILTERS: Record<"upcoming" | "history", VisitStatus[]> = {
  upcoming: ["scheduled", "in_progress"],
  history: ["completed", "missed", "cancelled", "scheduled"],
};

function VisitList({
  serviceUserId,
  view,
  canSchedule,
  onOpen,
  onEdit,
  onCancel,
}: {
  serviceUserId: number;
  view: "upcoming" | "history";
  canSchedule: boolean;
  onOpen: (visit: Visit) => void;
  onEdit: (visit: Visit) => void;
  onCancel: (visit: Visit) => void;
}) {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<VisitStatus | "">("");
  const { data, isLoading, error } = useClientVisits(serviceUserId, view, status, page);

  // Past its date and still "scheduled": nobody checked in and nobody has said why.
  const label = (visit: Visit) => (view === "history" && visit.status === "scheduled" ? "No check-in" : STATUS_LABEL[visit.status]);

  const columns: Column<Visit>[] = [
    {
      key: "when",
      header: "When",
      render: (row) => (
        <button type="button" className="text-left font-medium text-teal hover:text-teal/80" onClick={() => onOpen(row)}>
          {formatLongDate(row.visit_date)}
          <span className="block text-xs font-normal text-inksoft">
            {row.start_time}–{row.end_time}
          </span>
        </button>
      ),
    },
    { key: "title", header: "Visit", render: (row) => row.title ?? "Visit" },
    { key: "staff", header: "Assigned staff", render: visitStaffSummary },
    { key: "location", header: "Location", render: (row) => row.location ?? "Client's home" },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <>
          <StatusBadge label={label(row)} tone={label(row) === "No check-in" ? "warning" : VISIT_BADGE_TONE[row.status]} />
          {row.status === "cancelled" && row.cancellation_reason && <span className="mt-0.5 block text-xs text-inksoft">{row.cancellation_reason}</span>}
        </>
      ),
    },
    { key: "notes", header: "Notes", render: (row) => <span className="line-clamp-2 max-w-xs">{row.notes ?? "—"}</span> },
    {
      key: "actions",
      header: "",
      className: "w-12 text-right",
      render: (row) => (
        <RowActionsMenu
          label={`Actions for the visit on ${formatLongDate(row.visit_date)}`}
          actions={[
            { label: "View details", onClick: () => onOpen(row) },
            { label: "Reschedule or edit", onClick: () => onEdit(row), hidden: !canSchedule || !["scheduled", "missed", "cancelled"].includes(row.status) },
            { label: "Cancel visit", tone: "danger", onClick: () => onCancel(row), hidden: !canSchedule || !["scheduled", "in_progress"].includes(row.status) },
          ]}
        />
      ),
    },
  ];

  return (
    <>
      <div className="max-w-56">
        <FormField label="Status" htmlFor="client-visits-status">
          <Select
            id="client-visits-status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as VisitStatus | "");
              setPage(1);
            }}
          >
            <option value="">All</option>
            {FILTERS[view].map((s) => (
              <option key={s} value={s}>
                {view === "history" && s === "scheduled" ? "No check-in" : STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
        </FormField>
      </div>
      {error ? (
        <Alert tone="danger">{apiErrorMessage(error, "Could not load the visits. Please try again.")}</Alert>
      ) : (
        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          rowKey={(row) => row.id}
          isLoading={isLoading}
          emptyMessage={view === "upcoming" ? "No upcoming visits." : "No past visits."}
        />
      )}
      {data && <Pagination currentPage={data.meta.current_page} lastPage={data.meta.last_page} onPageChange={setPage} />}
    </>
  );
}
