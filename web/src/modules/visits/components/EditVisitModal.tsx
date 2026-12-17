import { useEffect, useState, type FormEvent } from "react";
import { Alert, Button, FormField, Input, Modal, Select, SelectWithOther, TagInput, Textarea } from "../../../design-system";
import { useStaff } from "../../staff/api";
import { deliversVisits } from "../../../lib/access";
import { VISIT_PRIORITIES, type Visit } from "../../../lib/types";
import { useUpdateVisit, type UpdateVisitInput } from "../api";
import { tenantSettings } from "../../../lib/preferences";
import { CancelVisitModal } from "./CancelVisitModal";

function visitToEditForm(visit: Visit): UpdateVisitInput {
  return {
    carer_id: visit.carer_id,
    title: visit.title ?? "",
    location: visit.location ?? "",
    visit_date: visit.visit_date,
    start_time: visit.start_time,
    end_time: visit.end_time,
    care_tasks: visit.care_tasks,
    medication_tasks: visit.medication_tasks,
    required_skills: visit.required_skills,
    priority: visit.priority,
    status: visit.status,
    notes: visit.notes ?? "",
  };
}

function errorMessage(err: unknown): string {
  const response = (err as { response?: { data?: { errors?: Record<string, string[]>; message?: string } } })
    .response;
  const errors = response?.data?.errors;
  if (errors) return Object.values(errors).flat().join(" ");
  return response?.data?.message ?? "Something went wrong. Please try again.";
}

export function EditVisitModal({ visit, onClose }: { visit: Visit | null; onClose: () => void }) {
  const [editForm, setEditForm] = useState<UpdateVisitInput>({});
  const [error, setError] = useState<string | null>(null);
  const { data: staff } = useStaff(1, 500);
  const updateVisit = useUpdateVisit(visit?.id ?? 0);
  // Cancelling needs a reason and a charge choice, so it has its own dialog.
  const [cancelling, setCancelling] = useState<Visit | null>(null);

  useEffect(() => {
    if (visit) {
      setEditForm(visitToEditForm(visit));
      setError(null);
    }
  }, [visit]);

  const carersRequired = visit?.carers_required ?? 1;
  const canCancel = visit && ["scheduled", "in_progress"].includes(visit.status);

  async function handleEdit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await updateVisit.mutateAsync(editForm);
    } catch (err) {
      setError(errorMessage(err));
      return;
    }
    onClose();
  }

  return (
    <>
    <Modal
      isOpen={Boolean(visit) && !cancelling}
      onClose={onClose}
      title="Edit Visit"
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {canCancel && (
            <Button variant="danger" onClick={() => setCancelling(visit)}>
              Cancel visit…
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
            <Button form="edit-visit-form" type="submit" isLoading={updateVisit.isPending}>
              Save
            </Button>
          </div>
        </div>
      }
    >
      <form id="edit-visit-form" onSubmit={handleEdit}>
        {error && (
          <div className="mb-4">
            <Alert tone="danger">{error}</Alert>
          </div>
        )}
        {carersRequired > 1 && (
          <p className="mb-4 rounded-lg bg-paper px-3 py-2 text-xs text-inksoft">
            Place {visit?.slot ?? 1} of {carersRequired} on a double-up call
            {(visit?.co_carers ?? []).length > 0 &&
              ` with ${(visit?.co_carers ?? []).map((c) => c.carer_name ?? "an unassigned place").join(", ")}`}
            . Changing the date or time moves every carer's place on the call.
          </p>
        )}
        {visit?.status === "cancelled" && (
          <p className="mb-4 rounded-lg bg-paper px-3 py-2 text-xs text-inksoft">
            Cancelled: {visit.cancellation_reason ?? "no reason recorded"} ·{" "}
            {visit.cancellation_charge_percent ? `charged ${visit.cancellation_charge_percent}%` : "no charge"}. Set the
            status back to Scheduled to reinstate it.
          </p>
        )}
        <FormField label="Visit type" htmlFor="edit-visit-title">
          <SelectWithOther
            id="edit-visit-title"
            options={tenantSettings().reference_data.visit_types ?? []}
            placeholder="Not set"
            otherPlaceholder="Name this visit"
            value={editForm.title ?? ""}
            onChange={(title) => setEditForm({ ...editForm, title })}
          />
        </FormField>
        <FormField label="Carer" htmlFor="edit-visit-carer">
          <Select
            id="edit-visit-carer"
            value={editForm.carer_id ?? ""}
            onChange={(e) => setEditForm({ ...editForm, carer_id: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">Unassigned</option>
            {(staff?.data ?? [])
              // Offer the people who deliver visits, but never drop whoever is
              // already assigned — otherwise editing an unrelated field on their
              // visit would silently unassign them.
              .filter((s) => deliversVisits(s.roles) || s.user_id === visit?.carer_id)
              .map((s) => (
                <option key={s.id} value={s.user_id}>
                  {s.name}
                </option>
              ))}
          </Select>
        </FormField>
        <FormField label="Visit date" htmlFor="edit-visit-date">
          <Input
            id="edit-visit-date"
            type="date"
            required
            value={editForm.visit_date ?? ""}
            onChange={(e) => setEditForm({ ...editForm, visit_date: e.target.value })}
          />
        </FormField>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField label="Start time" htmlFor="edit-visit-start">
            <Input
              id="edit-visit-start"
              type="time"
              required
              value={editForm.start_time ?? ""}
              onChange={(e) => setEditForm({ ...editForm, start_time: e.target.value })}
            />
          </FormField>
          <FormField label="End time" htmlFor="edit-visit-end">
            <Input
              id="edit-visit-end"
              type="time"
              required
              value={editForm.end_time ?? ""}
              onChange={(e) => setEditForm({ ...editForm, end_time: e.target.value })}
            />
          </FormField>
        </div>
        <FormField label="Location" htmlFor="edit-visit-location" hint="Leave blank for the client's home.">
          <Input
            id="edit-visit-location"
            maxLength={255}
            placeholder="Client's home"
            value={editForm.location ?? ""}
            onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
          />
        </FormField>
        <FormField label="Priority" htmlFor="edit-visit-priority">
          <Select
            id="edit-visit-priority"
            value={editForm.priority ?? "medium"}
            onChange={(e) => setEditForm({ ...editForm, priority: e.target.value as UpdateVisitInput["priority"] })}
          >
            {VISIT_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Status" htmlFor="edit-visit-status">
          <Select
            id="edit-visit-status"
            value={editForm.status ?? "scheduled"}
            onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
          >
            <option value="scheduled">Scheduled</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
            <option value="missed">Missed</option>
            {/* Cancelling goes through "Cancel visit…" so the reason and charge are recorded. */}
            {visit?.status === "cancelled" && <option value="cancelled">Cancelled</option>}
          </Select>
        </FormField>
        <FormField label="Care tasks" htmlFor="edit-visit-tasks">
          <TagInput
            id="edit-visit-tasks"
            suggestions={tenantSettings().reference_data.care_tasks}
            value={editForm.care_tasks ?? []}
            onChange={(care_tasks) => setEditForm({ ...editForm, care_tasks })}
            placeholder="e.g. Morning wash"
          />
        </FormField>
        <FormField label="Notes" htmlFor="edit-visit-notes">
          <Textarea
            id="edit-visit-notes"
            value={editForm.notes ?? ""}
            onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
          />
        </FormField>
      </form>
    </Modal>
    <CancelVisitModal
      visit={cancelling}
      onClose={() => setCancelling(null)}
      onCancelled={onClose}
    />
    </>
  );
}
