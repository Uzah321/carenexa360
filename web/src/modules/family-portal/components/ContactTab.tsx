import { useState, type FormEvent } from "react";
import { Alert, Button, Card, CardBody, CardHeader, FormField, Select, StatusBadge, Textarea } from "../../../design-system";
import { apiErrorMessage } from "../../../lib/api-error";
import { formatDate } from "../../../lib/preferences";
import type { ComplaintStatus } from "../../../lib/types";
import { useRaiseFamilyConcern } from "../api";
import { label } from "../format";
import type { ConcernCategory, FamilyConcern } from "../types";

const CATEGORY_LABELS: Record<ConcernCategory, string> = {
  timekeeping: "Visit times or lateness",
  missed_visit: "A missed visit",
  quality_of_care: "Quality of care",
  medication: "Medication",
  staff_conduct: "A carer's behaviour",
  communication: "Communication with the office",
  dignity_and_respect: "Dignity and respect",
  billing: "Billing",
  other: "Something else",
};

const STATUS: Record<ComplaintStatus, { text: string; tone: "info" | "warning" | "success" | "neutral" }> = {
  received: { text: "Received", tone: "info" },
  investigating: { text: "Being looked into", tone: "warning" },
  resolved: { text: "Resolved", tone: "success" },
  closed: { text: "Closed", tone: "neutral" },
  withdrawn: { text: "Withdrawn", tone: "neutral" },
};

export function ContactTab({
  serviceUserId,
  careManager,
  concerns,
}: {
  serviceUserId: number;
  careManager: string | null;
  concerns: FamilyConcern[];
}) {
  const raiseConcern = useRaiseFamilyConcern(serviceUserId);
  const [category, setCategory] = useState<ConcernCategory | "">("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!category || !description.trim()) {
      setError("Please choose what it's about and tell us what happened.");
      return;
    }
    setError(null);
    try {
      await raiseConcern.mutateAsync({ category, description: description.trim() });
      setCategory("");
      setDescription("");
      setSent(true);
    } catch (err) {
      setError(apiErrorMessage(err, "Your message couldn't be sent. Please try again."));
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <span className="font-semibold text-ink">Raise a concern</span>
        </CardHeader>
        <CardBody>
          <p className="mb-4 text-sm text-inksoft">
            Tell us if something isn't right. It goes straight to {careManager ? `${careManager}, the care manager,` : "the care team"} and
            you can follow its progress under &ldquo;Concerns you've raised&rdquo;. If someone is in danger, call 999.
          </p>
          {sent && (
            <div className="mb-4">
              <Alert tone="success">Thank you. We've received your concern and will be in touch.</Alert>
            </div>
          )}
          {error && (
            <div className="mb-4">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}
          <form onSubmit={(event) => void submit(event)} className="space-y-4">
            <FormField label="What is it about?" htmlFor="concern-category">
              <Select
                id="concern-category"
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value as ConcernCategory | "");
                  setSent(false);
                }}
              >
                <option value="">Choose one…</option>
                {Object.entries(CATEGORY_LABELS).map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="What happened?" htmlFor="concern-description">
              <Textarea
                id="concern-description"
                rows={5}
                maxLength={5000}
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                  setSent(false);
                }}
                placeholder="Include dates and times if you can."
              />
            </FormField>
            <Button type="submit" isLoading={raiseConcern.isPending}>
              Send to the care team
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <span className="font-semibold text-ink">Concerns you've raised</span>
        </CardHeader>
        <CardBody>
          {concerns.length === 0 ? (
            <p className="text-sm text-inksoft">You haven't raised any concerns.</p>
          ) : (
            <ul className="space-y-3">
              {concerns.map((concern) => (
                <li key={concern.id} className="border-b border-line pb-3 last:border-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-ink">{CATEGORY_LABELS[concern.category] ?? label(concern.category)}</span>
                    <StatusBadge label={STATUS[concern.status]?.text ?? label(concern.status)} tone={STATUS[concern.status]?.tone ?? "neutral"} />
                  </div>
                  <p className="text-xs text-inksoft">
                    Raised {formatDate(concern.received_date)}
                    {concern.resolved_date && ` · resolved ${formatDate(concern.resolved_date)}`}
                  </p>
                  <p className="mt-1 whitespace-pre-line text-sm text-inksoft">{concern.description}</p>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
