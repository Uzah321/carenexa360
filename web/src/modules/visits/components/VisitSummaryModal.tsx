import { Check, Circle } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, Modal, StatusBadge } from "../../../design-system";
import { formatTime } from "../../../lib/preferences";
import type { ServiceUser, Visit } from "../../../lib/types";
import { STATUS_LABEL, VISIT_BADGE_TONE } from "../schedule/styles";
import { formatDuration, formatLongDate, visitMinutes } from "../schedule/time";
import { visitStaff } from "../visitStaff";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-3 py-2 text-sm">
      <dt className="text-inksoft">{label}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </div>
  );
}

/** One visit from a client's calendar, with what can be done about it. */
export function VisitSummaryModal({
  visit,
  serviceUser,
  canSchedule,
  onEdit,
  onCancel,
  onClose,
}: {
  visit: Visit;
  serviceUser: ServiceUser;
  canSchedule: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onClose: () => void;
}) {
  const canCancel = canSchedule && ["scheduled", "in_progress"].includes(visit.status);
  // What has happened is a record. Only a visit still to come, missed or
  // cancelled can be moved or put back on.
  const canEdit = canSchedule && ["scheduled", "missed", "cancelled"].includes(visit.status);

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={visit.title ?? "Visit"}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {canCancel && (
            <Button variant="danger" onClick={onCancel}>
              Cancel visit…
            </Button>
          )}
          <div className="ml-auto flex items-center gap-3">
            {canSchedule && (
              <Link to={`/visits/${visit.id}`} className="text-sm font-medium text-teal hover:text-teal/80">
                Open visit page
              </Link>
            )}
            {canEdit ? <Button onClick={onEdit}>{visit.status === "cancelled" ? "Reinstate or edit" : "Reschedule or edit"}</Button> : <Button onClick={onClose}>Close</Button>}
          </div>
        </div>
      }
    >
      {visit.status === "cancelled" && (
        <div className="mb-3">
          <Alert tone="warning" title="Cancelled">
            {visit.cancellation_reason ?? "No reason was recorded."}
            {visit.cancelled_by_name ? ` By ${visit.cancelled_by_name}.` : ""}
            {visit.cancellation_notes && <span className="mt-1 block">{visit.cancellation_notes}</span>}
          </Alert>
        </div>
      )}
      <dl className="divide-y divide-line">
        <Row label="Status">
          <StatusBadge label={STATUS_LABEL[visit.status]} tone={VISIT_BADGE_TONE[visit.status]} />
        </Row>
        <Row label="When">
          {formatLongDate(visit.visit_date)}, {visit.start_time}–{visit.end_time}
          <span className="text-inksoft"> ({formatDuration(visitMinutes(visit))})</span>
        </Row>
        <Row label="Assigned staff">
          <ul className="space-y-0.5">
            {visitStaff(visit).map((member, index) => (
              <li key={index} className={member ? "" : "text-inksoft italic"}>
                {member ?? "Unassigned"}
              </li>
            ))}
          </ul>
        </Row>
        <Row label="Location">
          {visit.location ?? (
            <>
              Client's home
              {serviceUser.address && <span className="block text-xs whitespace-pre-line text-inksoft">{serviceUser.address}</span>}
            </>
          )}
        </Row>
        {(visit.check_in_at || visit.check_out_at) && (
          <Row label="Attended">
            {visit.check_in_at ? `In at ${formatTime(visit.check_in_at)}` : "No check-in"}
            {visit.check_out_at ? `, out at ${formatTime(visit.check_out_at)}` : ""}
          </Row>
        )}
        {(visit.care_tasks.length > 0 || visit.medication_tasks) && (
          <Row label="Care tasks">
            <ul className="space-y-0.5">
              {visit.care_tasks.map((task) => (
                <Task key={task} name={task} isDone={visit.completed_care_tasks.includes(task)} />
              ))}
              {visit.medication_tasks && <Task name="Medication" isDone={visit.medication_tasks_completed} />}
            </ul>
          </Row>
        )}
        <Row label="Notes">{visit.notes ? <span className="whitespace-pre-line">{visit.notes}</span> : <span className="text-inksoft">None</span>}</Row>
      </dl>
    </Modal>
  );
}

function Task({ name, isDone }: { name: string; isDone: boolean }) {
  const Icon = isDone ? Check : Circle;
  return (
    <li className="flex items-center gap-1.5">
      <Icon className={`size-3.5 shrink-0 ${isDone ? "text-lime" : "text-inksoft/60"}`} aria-hidden />
      {name}
      <span className="sr-only">{isDone ? "(done)" : "(not done)"}</span>
    </li>
  );
}
