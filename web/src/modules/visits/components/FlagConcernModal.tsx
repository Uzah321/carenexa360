import { useState, type FormEvent } from "react";
import { Alert, Button, FormField, Modal, Select, Textarea } from "../../../design-system";
import { apiErrorMessage } from "../../../lib/api-error";
import {
  CARER_CONCERN_CATEGORIES,
  INCIDENT_SEVERITIES,
  INCIDENT_TYPE_LABELS,
  type IncidentSeverity,
  type IncidentType,
  type Visit,
} from "../../../lib/types";
import { useCreateIncident } from "../../incidents/api";

const SEVERITY_LABEL: Record<IncidentSeverity, string> = {
  low: "Low — note for the office",
  medium: "Medium — needs a manager to look today",
  high: "High — needs a manager now",
  critical: "Critical — emergency services involved",
};

/**
 * Lets a carer flag something to a manager during (or straight after) a call:
 * a category, how serious it is, what happened and what they did. It's logged
 * as an incident linked to the visit, and the organisation's managers are
 * emailed straight away.
 */
interface FlagConcernModalProps {
  visit: Visit;
  isOpen: boolean;
  onClose: () => void;
}

export function FlagConcernModal(props: FlagConcernModalProps) {
  // Remounted on each opening so the form starts blank.
  return props.isOpen ? <FlagConcernForm {...props} /> : null;
}

function FlagConcernForm({ visit, isOpen, onClose }: FlagConcernModalProps) {
  const createIncident = useCreateIncident();
  const [type, setType] = useState<IncidentType | "">("");
  const [severity, setSeverity] = useState<IncidentSeverity>("medium");
  const [description, setDescription] = useState("");
  const [action, setAction] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!type) {
      setError("Choose what kind of concern this is.");
      return;
    }
    setError(null);
    try {
      await createIncident.mutateAsync({
        visit_id: visit.id,
        type,
        severity,
        description: description.trim(),
        immediate_action: action.trim() || undefined,
      });
      setSent(true);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not send this to a manager. Please try again, or phone the office."));
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Flag a concern to a manager"
      footer={
        sent ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button form="flag-concern-form" type="submit" isLoading={createIncident.isPending}>
              Send to manager
            </Button>
          </>
        )
      }
    >
      {sent ? (
        <Alert tone="success" title="Sent">
          Your managers have been told and it's been logged against this visit. If anyone is in danger, call 999 first.
        </Alert>
      ) : (
        <form id="flag-concern-form" onSubmit={handleSubmit}>
          <p className="mb-4 text-sm text-inksoft">
            About {visit.service_user_name ?? "this client"}'s visit at {visit.start_time}. If anyone is in immediate
            danger, call 999 first.
          </p>
          {error && (
            <div className="mb-4">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}
          <FormField label="What kind of concern?" htmlFor="concern-type">
            <Select
              id="concern-type"
              required
              value={type}
              onChange={(e) => setType(e.target.value as IncidentType)}
            >
              <option value="" disabled>
                Select a category
              </option>
              {CARER_CONCERN_CATEGORIES.map((t) => (
                <option key={t} value={t}>
                  {INCIDENT_TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="How serious is it?" htmlFor="concern-severity">
            <Select
              id="concern-severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}
            >
              {INCIDENT_SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {SEVERITY_LABEL[s]}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="What happened?" htmlFor="concern-description">
            <Textarea
              id="concern-description"
              required
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what you saw or were told, when, and who was involved"
            />
          </FormField>
          <FormField label="What did you do about it?" htmlFor="concern-action">
            <Textarea
              id="concern-action"
              rows={2}
              value={action}
              onChange={(e) => setAction(e.target.value)}
              placeholder="e.g. Helped her back to her chair, checked for injuries, called the GP"
            />
          </FormField>
        </form>
      )}
    </Modal>
  );
}
