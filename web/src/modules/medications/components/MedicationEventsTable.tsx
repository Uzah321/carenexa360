import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button, Card, CardBody, CardHeader, DataTable, EmptyState, Input, StatusBadge, type Column } from "../../../design-system";
import { todayIso } from "../../../lib/dates";
import { formatDate, formatTime } from "../../../lib/preferences";
import { administrationLabel } from "../administration";
import { useMedicationEvents, type MedicationEvent, type MedicationEventStatus } from "../api";

const PENDING: Record<string, { label: string; tone: "info" | "warning" | "danger" | "neutral" }> = {
  upcoming: { label: "Upcoming", tone: "neutral" },
  due: { label: "Due now", tone: "info" },
  overdue: { label: "Overdue", tone: "danger" },
  not_recorded: { label: "Not recorded", tone: "danger" },
};

function statusTone(status: MedicationEventStatus): "success" | "warning" | "danger" | "info" | "neutral" {
  if (status in PENDING) return PENDING[status].tone;
  if (status === "administered" || status === "prn" || status === "self_administered") return "success";
  if (status === "missed") return "danger";
  return "warning";
}

function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return next.toISOString().slice(0, 10);
}

/**
 * The client's eMAR for one day, as a table: each scheduled dose and what was
 * recorded for it, plus PRN doses. Doses are recorded from the Medicines
 * view or during a visit; this is where the day is checked.
 */
export function MedicationEventsTable({ serviceUserId }: { serviceUserId: number }) {
  const [date, setDate] = useState(todayIso());
  const { data, isLoading } = useMedicationEvents(serviceUserId, date);
  const isToday = date === todayIso();

  const columns: Column<MedicationEvent>[] = [
    {
      key: "time",
      header: "Time",
      render: (row) => (
        <div className="font-mono text-sm">
          {row.time}
          {!row.scheduled && <div className="font-sans text-[11px] text-inksoft">{row.medication.is_prn ? "PRN" : "Unscheduled"}</div>}
        </div>
      ),
    },
    {
      key: "medicine",
      header: "Medicine",
      render: (row) => (
        <div>
          <div className="font-medium text-ink">
            {row.medication.name}
            {row.medication.strength && ` ${row.medication.strength}`}
          </div>
          <div className="text-xs text-inksoft">
            {[row.medication.dose, row.medication.route].filter(Boolean).join(" · ")}
            {row.medication.is_controlled_drug && " · Controlled drug"}
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Outcome",
      render: (row) => (
        <StatusBadge
          label={row.status in PENDING ? PENDING[row.status].label : administrationLabel({ status: row.status as never, not_given_reason: row.not_given_reason })}
          tone={statusTone(row.status)}
        />
      ),
    },
    { key: "recorded", header: "Recorded", render: (row) => (row.recorded_at ? formatTime(row.recorded_at) : "—") },
    {
      key: "by",
      header: "By",
      render: (row) =>
        row.recorded_by ? (
          <div className="text-sm">
            {row.recorded_by}
            {row.witness && <div className="text-xs text-inksoft">Witness: {row.witness}</div>}
          </div>
        ) : (
          "—"
        ),
    },
    {
      key: "notes",
      header: "Notes",
      render: (row) => (
        <span className="text-sm text-inksoft">
          {[row.stock_checked ? "Stock checked" : null, row.notes].filter(Boolean).join(" · ") || "—"}
        </span>
      ),
    },
  ];

  const summary = data?.summary;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>Daily medication events</span>
          <div className="flex items-center gap-1.5">
            <Button variant="secondary" className="px-2 py-1.5" aria-label="Previous day" onClick={() => setDate(shiftDate(date, -1))}>
              <ChevronLeft className="size-4" aria-hidden />
            </Button>
            <div className="w-40">
              <Input type="date" aria-label="Day" value={date} max={todayIso()} onChange={(e) => e.target.value && setDate(e.target.value)} />
            </div>
            <Button
              variant="secondary"
              className="px-2 py-1.5"
              aria-label="Next day"
              disabled={isToday}
              onClick={() => setDate(shiftDate(date, 1))}
            >
              <ChevronRight className="size-4" aria-hidden />
            </Button>
            {!isToday && (
              <Button variant="ghost" className="px-2 py-1.5" onClick={() => setDate(todayIso())}>
                Today
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardBody>
        {summary && (
          <div className="mb-4 flex flex-wrap gap-2 text-sm">
            <StatusBadge label={`${summary.given} given`} tone="success" />
            <StatusBadge label={`${summary.not_given} not given`} tone="warning" />
            <StatusBadge label={`${summary.missed} missed`} tone={summary.missed > 0 ? "danger" : "neutral"} />
            <StatusBadge
              label={`${summary.outstanding} ${isToday ? "due or overdue" : "not recorded"}`}
              tone={summary.outstanding > 0 ? "danger" : "neutral"}
            />
            {summary.upcoming > 0 && <StatusBadge label={`${summary.upcoming} still to come`} tone="neutral" />}
          </div>
        )}
        {!isLoading && (data?.events ?? []).length === 0 ? (
          <EmptyState message={`No medication was due or recorded on ${formatDate(date)}.`} />
        ) : (
          <DataTable columns={columns} rows={data?.events ?? []} rowKey={(row) => row.key} isLoading={isLoading} />
        )}
      </CardBody>
    </Card>
  );
}
