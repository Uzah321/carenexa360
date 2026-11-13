import { useState } from "react";
import { Alert, Button, FormField, Modal, Select, Textarea } from "../../../design-system";
import { apiErrorMessage } from "../../../lib/api-error";
import { tenantSettings } from "../../../lib/preferences";
import type { Visit } from "../../../lib/types";
import { useCancelVisit } from "../api";

/**
 * Cancel a visit with a reason and notes, choosing whether the client is
 * still charged — some local-authority-funded calls remain chargeable when
 * cancelled for certain reasons. A double-up is cancelled as a whole.
 */
interface CancelVisitModalProps {
  visit: Visit | null;
  onClose: () => void;
  onCancelled?: () => void;
}

export function CancelVisitModal(props: CancelVisitModalProps) {
  // Keyed on the visit so each opening starts with a blank form.
  return <CancelVisitForm key={props.visit?.id ?? "closed"} {...props} />;
}

function CancelVisitForm({ visit, onClose, onCancelled }: CancelVisitModalProps) {
  const cancelVisit = useCancelVisit();
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendingCharge, setPendingCharge] = useState<boolean | null>(null);

  const reasons = tenantSettings().reference_data.cancellation_reasons ?? [];
  const chargePercent = tenantSettings().cancellation_charge_percent ?? 100;
  const isDoubleUp = (visit?.carers_required ?? 1) > 1;

  async function submit(charge: boolean) {
    if (!visit) return;
    if (!reason) {
      setError("Choose a reason for the cancellation.");
      return;
    }
    setError(null);
    setPendingCharge(charge);
    try {
      await cancelVisit.mutateAsync({ id: visit.id, reason, notes: notes.trim() || undefined, charge });
      onCancelled?.();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not cancel this visit. Please try again."));
    } finally {
      setPendingCharge(null);
    }
  }

  return (
    <Modal
      isOpen={Boolean(visit)}
      onClose={onClose}
      title="Cancel visit"
      footer={
        <div className="flex w-full flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={cancelVisit.isPending}>
            Do not cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => void submit(false)}
            isLoading={cancelVisit.isPending && pendingCharge === false}
            disabled={cancelVisit.isPending}
          >
            Cancel visit – No charge
          </Button>
          <Button
            variant="danger"
            onClick={() => void submit(true)}
            isLoading={cancelVisit.isPending && pendingCharge === true}
            disabled={cancelVisit.isPending}
          >
            Cancel visit – Charge ({chargePercent}%)
          </Button>
        </div>
      }
    >
      {visit && (
        <p className="mb-4 text-sm text-inksoft">
          {visit.service_user_name ?? "This service user"}'s visit on {visit.visit_date}, {visit.start_time}–{visit.end_time}
          {isDoubleUp ? ` — all ${visit.carers_required} carers' places on this call will be cancelled.` : "."}
        </p>
      )}
      {error && (
        <div className="mb-4">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      <FormField label="Reason for cancellation" htmlFor="cancel-reason">
        <Select id="cancel-reason" required value={reason} onChange={(e) => setReason(e.target.value)}>
          <option value="" disabled>
            Select a cancellation reason
          </option>
          {reasons.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField label="Cancellation notes" htmlFor="cancel-notes">
        <Textarea
          id="cancel-notes"
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Who called, when, and anything the office needs to know"
        />
      </FormField>
      <p className="text-xs text-inksoft">
        "Charge" bills {chargePercent}% of the planned visit on the client's next invoice. Change the percentage in
        Settings → General.
      </p>
    </Modal>
  );
}
