import { useState } from "react";
import { StatusBadge } from "../../../design-system";
import { formatDate, formatTime } from "../../../lib/preferences";
import { label, VISIT_STATUS_LABEL, VISIT_STATUS_TONE } from "../format";
import type { FamilyVisit } from "../types";

function carerText(visit: FamilyVisit): string {
  if (visit.carer_names.length === 0) return "Carer not yet assigned";
  return visit.carer_names.join(" & ");
}

/**
 * One call: planned time, who came, and — opened up — when they actually
 * arrived and left and which tasks were done.
 */
export function VisitRow({ visit, showDate = true }: { visit: FamilyVisit; showDate?: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const hasDetail =
    visit.arrived_at !== null || visit.care_tasks.length > 0 || visit.medication_tasks || visit.cancellation_reason !== null;

  return (
    <li className="py-3">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        disabled={!hasDetail}
        aria-expanded={hasDetail ? isOpen : undefined}
        className="flex w-full flex-wrap items-center justify-between gap-2 text-left disabled:cursor-default"
      >
        <div>
          <p className="text-sm font-semibold text-ink">
            {showDate && `${formatDate(visit.visit_date)} · `}
            {visit.start_time}–{visit.end_time}
          </p>
          <p className="text-sm text-inksoft">{carerText(visit)}</p>
        </div>
        <span className="flex items-center gap-2">
          <StatusBadge label={VISIT_STATUS_LABEL[visit.status]} tone={VISIT_STATUS_TONE[visit.status]} />
          {hasDetail && <span className="text-xs font-medium text-teal">{isOpen ? "Hide" : "Details"}</span>}
        </span>
      </button>

      {isOpen && (
        <div className="mt-3 space-y-3 rounded-xl bg-paper px-4 py-3 text-sm">
          {visit.status === "cancelled" && (
            <p className="text-inksoft">
              <span className="font-medium text-ink">Reason: </span>
              {visit.cancellation_reason ?? "Not recorded"}
            </p>
          )}
          {visit.arrived_at && (
            <p className="text-inksoft">
              <span className="font-medium text-ink">Arrived </span>
              {formatTime(visit.arrived_at)}
              {visit.left_at && (
                <>
                  <span className="font-medium text-ink"> · Left </span>
                  {formatTime(visit.left_at)}
                </>
              )}
            </p>
          )}
          {(visit.care_tasks.length > 0 || visit.medication_tasks) && (
            <ul className="space-y-1">
              {visit.care_tasks.map((task) => (
                <TaskLine key={task} task={task} isDone={visit.completed_care_tasks.includes(task)} visit={visit} />
              ))}
              {visit.medication_tasks && (
                <TaskLine task="Medication" isDone={visit.medication_tasks_completed} visit={visit} />
              )}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

function TaskLine({ task, isDone, visit }: { task: string; isDone: boolean; visit: FamilyVisit }) {
  // Before or during a visit nothing is "not done" yet — it's just planned.
  const isFinished = visit.status === "completed" || visit.status === "missed";
  const mark = isDone ? "✓" : isFinished ? "✗" : "•";
  const tone = isDone ? "text-lime" : isFinished ? "text-coral" : "text-inksoft";

  return (
    <li className="flex items-center gap-2">
      <span aria-hidden className={`w-4 text-center font-bold ${tone}`}>
        {mark}
      </span>
      <span className="text-ink">{label(task)}</span>
      {isFinished && !isDone && <span className="text-xs text-inksoft">(not recorded as done)</span>}
    </li>
  );
}
