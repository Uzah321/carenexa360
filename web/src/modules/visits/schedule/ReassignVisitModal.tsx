import { useMemo, useState, type FormEvent } from "react";
import { Alert, Button, FormField, Modal, Select } from "../../../design-system";
import type { StaffMember, Visit } from "../../../lib/types";
import { useRescheduleVisit } from "../api";
import { formatLongDate, timeToMinutes } from "./time";

function errorMessage(err: unknown): string {
  const response = (err as { response?: { data?: { errors?: Record<string, string[]>; message?: string } } }).response;
  const errors = response?.data?.errors;
  if (errors) return Object.values(errors).flat().join(" ");
  return response?.data?.message ?? "Couldn't reassign the visit. Please try again.";
}

/**
 * Hands a visit to another carer. Carers already busy at that time are listed
 * but can't be picked (the server would refuse the clash anyway), and anyone
 * missing a skill the call asks for is flagged rather than hidden.
 */
export function ReassignVisitModal({
  visit,
  carers,
  visitsByCarer,
  onClose,
}: {
  visit: Visit | null;
  carers: StaffMember[];
  /** Every visit on screen, by carer, to tell who is free at the time. */
  visitsByCarer: Map<number, Visit[]>;
  onClose: () => void;
}) {
  return visit ? (
    <ReassignForm key={visit.id} visit={visit} carers={carers} visitsByCarer={visitsByCarer} onClose={onClose} />
  ) : null;
}

function ReassignForm({
  visit,
  carers,
  visitsByCarer,
  onClose,
}: {
  visit: Visit;
  carers: StaffMember[];
  visitsByCarer: Map<number, Visit[]>;
  onClose: () => void;
}) {
  const [carerId, setCarerId] = useState<number | "">("");
  const [error, setError] = useState<string | null>(null);
  const reschedule = useRescheduleVisit();

  const options = useMemo(() => {
    const start = timeToMinutes(visit.start_time);
    const end = timeToMinutes(visit.end_time);
    const onSameCall = new Set((visit.co_carers ?? []).map((c) => c.carer_id).filter((id): id is number => id !== null));
    return carers
      .filter((c) => c.user_id !== visit.carer_id)
      .map((carer) => {
        const clash = (visitsByCarer.get(carer.user_id) ?? []).find(
          (v) =>
            v.id !== visit.id &&
            v.status !== "cancelled" &&
            v.visit_date === visit.visit_date &&
            timeToMinutes(v.start_time) < end &&
            timeToMinutes(v.end_time) > start,
        );
        const missing = visit.required_skills.filter((s) => !carer.skills.includes(s));
        const blocked = onSameCall.has(carer.user_id)
          ? "already on this call"
          : clash
            ? `busy ${clash.start_time}–${clash.end_time}`
            : null;
        return { carer, blocked, missing };
      })
      .sort((a, b) => Number(Boolean(a.blocked)) - Number(Boolean(b.blocked)) || a.carer.name.localeCompare(b.carer.name));
  }, [carers, visit, visitsByCarer]);

  const chosen = options.find((o) => o.carer.user_id === carerId);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!chosen) return;
    setError(null);
    try {
      await reschedule.mutateAsync({ id: visit.id, carer_id: chosen.carer.user_id, carer_name: chosen.carer.name });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={visit.carer_id ? "Reassign visit" : "Assign a carer"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button form="reassign-visit-form" type="submit" isLoading={reschedule.isPending} disabled={!chosen}>
            {visit.carer_id ? "Reassign" : "Assign"}
          </Button>
        </>
      }
    >
      <form id="reassign-visit-form" onSubmit={handleSubmit}>
        <p className="mb-4 text-sm text-inksoft">
          {visit.service_user_name ?? "Client"}, {formatLongDate(visit.visit_date)} {visit.start_time}–{visit.end_time}
          {visit.carer_name ? ` · now with ${visit.carer_name}` : " · no carer yet"}
        </p>
        {error && (
          <div className="mb-4">
            <Alert tone="danger">{error}</Alert>
          </div>
        )}
        <FormField label="Give it to" htmlFor="reassign-carer">
          <Select
            id="reassign-carer"
            required
            value={carerId}
            onChange={(e) => setCarerId(e.target.value ? Number(e.target.value) : "")}
          >
            <option value="" disabled>
              Choose a carer
            </option>
            {options.map(({ carer, blocked, missing }) => (
              <option key={carer.user_id} value={carer.user_id} disabled={Boolean(blocked)}>
                {carer.name}
                {blocked ? ` — ${blocked}` : " — free"}
                {!blocked && missing.length > 0 ? ` (no ${missing.join(", ")})` : ""}
              </option>
            ))}
          </Select>
        </FormField>
        {chosen && chosen.missing.length > 0 && (
          <Alert tone="warning">
            {chosen.carer.name} doesn&rsquo;t have {chosen.missing.join(", ")}, which this visit asks for.
          </Alert>
        )}
        {(visit.carers_required ?? 1) > 1 && (
          <p className="mt-3 text-xs text-inksoft">
            This is a double-up: only this carer&rsquo;s place ({visit.slot ?? 1} of {visit.carers_required}) changes.
          </p>
        )}
      </form>
    </Modal>
  );
}
