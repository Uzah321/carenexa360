import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  FormField,
  Input,
  PageHeader,
  StatusBadge,
  Textarea,
} from "../../../design-system";
import { useCheckIn, useCheckOut, useUpdateVisit, useVisit, type CheckInInput } from "../api";
import { IssueOverrideCodeCard } from "../components/IssueOverrideCodeCard";
import { CancelVisitModal } from "../components/CancelVisitModal";
import { ClientAlertsPanel } from "../components/ClientAlerts";
import { FlagConcernModal } from "../components/FlagConcernModal";
import { TIME_BAND_LABEL, TIME_BAND_STYLE, timeBandFor } from "../timeBands";
import { useCurrentDutyPeriod } from "../../tracking/api";
import { ACCESS } from "../../../lib/access";
import { useAuth } from "../../../lib/auth-context";
import { getCurrentPosition } from "../../../lib/geolocation";
import type { VisitStatus } from "../../../lib/types";
import { formatDateTime } from "../../../lib/preferences";

const STATUS_TONE: Record<VisitStatus, "success" | "warning" | "neutral" | "danger" | "info"> = {
  scheduled: "info",
  in_progress: "warning",
  completed: "success",
  missed: "danger",
  cancelled: "neutral",
};

export function VisitDetailPage() {
  const { visitId } = useParams<{ visitId: string }>();
  const id = Number(visitId);
  const { data: visit, isLoading } = useVisit(id);
  const checkIn = useCheckIn(id);
  const checkOut = useCheckOut(id);
  const updateVisit = useUpdateVisit(id);

  // Starting a visit requires being checked in for work — the API enforces this,
  // and disabling the button here means a carer finds out before they tap it
  // rather than after. Scheduling roles are exempt because starting a visit for
  // someone else is an administrative action, not them going out on the round.
  const { user, hasAnyRole } = useAuth();
  const { data: dutyPeriod } = useCurrentDutyPeriod();
  const canStartVisit = Boolean(dutyPeriod) || hasAnyRole(ACCESS.SCHEDULING) || !user;

  const canCancel = hasAnyRole(ACCESS.SCHEDULING);
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [isConcernOpen, setIsConcernOpen] = useState(false);

  const [error, setError] = useState<string | null>(null);
  // Outside the client's zone, the visit's own carer needs the office's
  // override code; office staff recording it for them give a reason.
  const [overrideCode, setOverrideCode] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [needsOverride, setNeedsOverride] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");

  // Mirrors the server value but updates immediately on click — checkboxes
  // bound straight to the query result would flicker back to unchecked for
  // the round-trip duration, since React re-renders a controlled input with
  // its old prop value until the mutation resolves and the query refetches.
  const [completedTasks, setCompletedTasks] = useState<string[]>([]);
  const [medicationDone, setMedicationDone] = useState(false);

  useEffect(() => {
    setNoteDraft(visit?.notes ?? "");
  }, [visit?.notes]);

  useEffect(() => {
    setCompletedTasks(visit?.completed_care_tasks ?? []);
    setMedicationDone(visit?.medication_tasks_completed ?? false);
  }, [visit?.completed_care_tasks, visit?.medication_tasks_completed]);

  const tasksEditable = visit?.status === "in_progress";

  function toggleTask(task: string) {
    const next = completedTasks.includes(task)
      ? completedTasks.filter((t) => t !== task)
      : [...completedTasks, task];
    setCompletedTasks(next);
    updateVisit.mutate({ completed_care_tasks: next });
  }

  function toggleMedication() {
    const next = !medicationDone;
    setMedicationDone(next);
    updateVisit.mutate({ medication_tasks_completed: next });
  }

  function saveNote() {
    updateVisit.mutate({ notes: noteDraft });
  }

  const isOwnVisit = Boolean(user && visit?.carer_id === user.id);

  async function locate(): Promise<Pick<CheckInInput, "latitude" | "longitude" | "accuracy">> {
    try {
      const position = await getCurrentPosition();
      return { latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy };
    } catch {
      // No fix at all: send without one; the API asks for an override code.
      return {};
    }
  }

  async function recordEnd(end: "in" | "out") {
    setError(null);
    const location = await locate();
    try {
      await (end === "in" ? checkIn : checkOut).mutateAsync({
        ...location,
        override_code: needsOverride && isOwnVisit ? overrideCode : undefined,
        override_reason: needsOverride && !isOwnVisit ? overrideReason : undefined,
      });
      setNeedsOverride(false);
      setOverrideCode("");
      setOverrideReason("");
    } catch (err) {
      if (isGeofenceError(err)) setNeedsOverride(true);
      setError(getAxiosMessage(err, `Could not check ${end}.`));
    }
  }

  if (isLoading || !visit) {
    return (
      <Card>
        <CardBody>Loading…</CardBody>
      </Card>
    );
  }

  const band = timeBandFor(visit.start_time);
  const carersRequired = visit.carers_required ?? 1;
  const isCancelled = visit.status === "cancelled";

  return (
    <div>
      <PageHeader
        title={`Visit — ${visit.service_user_name}`}
        breadcrumbs={[
          // A carer works from My Day; the full Visits list is for scheduling roles.
          canCancel ? { label: "Visits", to: "/visits" } : { label: "My Day", to: "/my-day" },
          { label: `#${visit.id}` },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={visit.status.replaceAll("_", " ")} tone={STATUS_TONE[visit.status]} />
            {!isCancelled && (
              <Button variant="secondary" onClick={() => setIsConcernOpen(true)}>
                Flag a concern
              </Button>
            )}
            {canCancel && ["scheduled", "in_progress"].includes(visit.status) && (
              <Button variant="danger" onClick={() => setIsCancelOpen(true)}>
                Cancel visit
              </Button>
            )}
          </div>
        }
      />

      <ClientAlertsPanel alerts={visit.client_alerts} />

      {isCancelled && (
        <div className="mb-4">
          <Alert tone="warning" title="This visit was cancelled">
            {visit.cancellation_reason ?? "No reason was recorded."}
            {" · "}
            {visit.cancellation_charge_percent ? `Charged at ${visit.cancellation_charge_percent}%` : "No charge"}
            {visit.cancelled_by_name ? ` · by ${visit.cancelled_by_name}` : ""}
            {visit.cancelled_at ? ` on ${formatDateTime(visit.cancelled_at)}` : ""}
            {visit.cancellation_notes && <span className="mt-1 block">{visit.cancellation_notes}</span>}
          </Alert>
        </div>
      )}

      <Card>
        <CardHeader>Visit Details</CardHeader>
        <CardBody>
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-inksoft">Date</dt>
              <dd className="font-medium text-ink">{visit.visit_date}</dd>
            </div>
            <div>
              <dt className="text-inksoft">Time</dt>
              <dd className="flex items-center gap-2 font-medium text-ink">
                {visit.start_time}–{visit.end_time}
                <span
                  className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${TIME_BAND_STYLE[band].bg} ${TIME_BAND_STYLE[band].border}`}
                >
                  {TIME_BAND_LABEL[band]}
                </span>
              </dd>
            </div>
            {visit.title && (
              <div>
                <dt className="text-inksoft">Visit type</dt>
                <dd className="font-medium text-ink">{visit.title}</dd>
              </div>
            )}
            <div>
              <dt className="text-inksoft">Location</dt>
              <dd className="font-medium text-ink">{visit.location ?? "Client's home"}</dd>
            </div>
            <div>
              <dt className="text-inksoft">Carer</dt>
              <dd className="font-medium text-ink">
                {visit.carer_name ?? "Unassigned"}
                {carersRequired > 1 && (
                  <span className="ml-2 text-xs font-normal text-inksoft">
                    place {visit.slot ?? 1} of {carersRequired}
                  </span>
                )}
              </dd>
            </div>
            {carersRequired > 1 && (
              <div>
                <dt className="text-inksoft">Also on this call</dt>
                <dd className="font-medium text-ink">
                  {(visit.co_carers ?? []).length === 0
                    ? "—"
                    : (visit.co_carers ?? [])
                        .map((c) => `${c.carer_name ?? "Unassigned place"} (${c.status.replaceAll("_", " ")})`)
                        .join(", ")}
                </dd>
              </div>
            )}
          </dl>

          {(visit.care_tasks.length > 0 || visit.medication_tasks) && (
            <div className="mt-5 border-t border-line pt-4">
              <h3 className="mb-2 text-sm font-semibold text-ink">Care Tasks</h3>
              {!tasksEditable && (
                <p className="mb-2 text-xs text-inksoft">
                  {visit.status === "scheduled"
                    ? "Tasks can be ticked off once you've checked in."
                    : "This visit is closed — tasks can no longer be changed."}
                </p>
              )}
              <div className="space-y-2">
                {visit.care_tasks.map((task) => (
                  <Checkbox
                    key={task}
                    id={`task-${task}`}
                    label={task}
                    checked={completedTasks.includes(task)}
                    disabled={!tasksEditable}
                    onChange={() => toggleTask(task)}
                  />
                ))}
                {visit.medication_tasks && (
                  <Checkbox
                    id="task-medication"
                    label="Administer medication"
                    checked={medicationDone}
                    disabled={!tasksEditable}
                    onChange={toggleMedication}
                  />
                )}
              </div>
            </div>
          )}

          <div className="mt-5 border-t border-line pt-4">
            <FormField label="Care note" htmlFor="visit-note">
              <Textarea
                id="visit-note"
                rows={3}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
              />
            </FormField>
            <Button variant="secondary" onClick={saveNote} isLoading={updateVisit.isPending} disabled={noteDraft === (visit.notes ?? "")}>
              Save note
            </Button>
          </div>

          {error && (
            <div className="mt-4">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}

          {needsOverride && (
            <div className="mt-4 rounded-lg border border-amber/50 bg-ambertint/50 p-3">
              {isOwnVisit ? (
                <>
                  <FormField label="Override code from the office" htmlFor="override-code">
                    <Input
                      id="override-code"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="6-digit code"
                      maxLength={9}
                      className="max-w-40 font-mono tracking-widest"
                      value={overrideCode}
                      onChange={(e) => setOverrideCode(e.target.value)}
                    />
                  </FormField>
                  <p className="text-xs text-inksoft">
                    At the client's home but can't check {visit.status === "scheduled" ? "in" : "out"} here? Call the office: they'll read you a
                    code for this visit. Enter it, then tap {visit.status === "scheduled" ? "Check In" : "Check Out"} again.
                  </p>
                </>
              ) : (
                <FormField label="Reason for recording this away from the client's home" htmlFor="override-reason">
                  <Textarea id="override-reason" value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} />
                </FormField>
              )}
            </div>
          )}

          {visit.status === "scheduled" && !canStartVisit && (
            <div className="mt-4">
              <Alert tone="info">
                You need to check in for work on My Day before starting a visit.
              </Alert>
            </div>
          )}

          <div className="mt-4 flex gap-2">
            {visit.status === "scheduled" && (
              <Button
                onClick={() => recordEnd("in")}
                isLoading={checkIn.isPending}
                disabled={!canStartVisit || (needsOverride && (isOwnVisit ? overrideCode.trim() === "" : overrideReason.trim() === ""))}
              >
                Check In
              </Button>
            )}
            {visit.status === "in_progress" && (
              <Button
                onClick={() => recordEnd("out")}
                isLoading={checkOut.isPending}
                disabled={needsOverride && (isOwnVisit ? overrideCode.trim() === "" : overrideReason.trim() === "")}
              >
                Check Out
              </Button>
            )}
          </div>

          {visit.check_in_at && (
            <p className="mt-3 text-sm text-inksoft">
              Checked in at {formatDateTime(visit.check_in_at)}
            </p>
          )}
          {visit.check_out_at && (
            <p className="text-sm text-inksoft">
              Checked out at {formatDateTime(visit.check_out_at)}
            </p>
          )}
          {visit.override_reason && <p className="mt-1 text-xs text-inksoft">Check-in override — {visit.override_reason}</p>}
          {visit.check_out_override_reason && (
            <p className="mt-1 text-xs text-inksoft">Check-out override — {visit.check_out_override_reason}</p>
          )}
        </CardBody>
      </Card>

      {canCancel && !isOwnVisit && ["scheduled", "in_progress"].includes(visit.status) && (
        <IssueOverrideCodeCard visitId={visit.id} carerName={visit.carer_name ?? null} />
      )}

      <FlagConcernModal visit={visit} isOpen={isConcernOpen} onClose={() => setIsConcernOpen(false)} />
      <CancelVisitModal visit={isCancelOpen ? visit : null} onClose={() => setIsCancelOpen(false)} />
    </div>
  );
}

/** A refusal about where the carer is, which an override can get past. */
function isGeofenceError(err: unknown): boolean {
  const response = (err as { response?: { status?: number; data?: { errors?: Record<string, string[]> } } }).response;
  if (response?.status !== 422) return false;
  const fields = Object.keys(response.data?.errors ?? {});
  return fields.some((field) => ["latitude", "override_code", "override_reason"].includes(field));
}

function getAxiosMessage(err: unknown, fallback: string): string {
  const response = (err as { response?: { data?: { errors?: Record<string, string[]>; message?: string } } }).response;
  const errors = response?.data?.errors;
  if (errors) return Object.values(errors).flat().join(" ");
  return response?.data?.message ?? (err instanceof Error ? err.message : fallback);
}
