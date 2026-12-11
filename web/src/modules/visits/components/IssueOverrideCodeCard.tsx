import { KeyRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Alert, Button, Card, CardBody, CardHeader, FormField, Modal, Select, Textarea } from "../../../design-system";
import { apiErrorMessage } from "../../../lib/api-error";
import { formatTime } from "../../../lib/preferences";
import { useIssueOverrideCode, type IssuedOverrideCode } from "../api";

const COMMON_REASONS = [
  "No mobile signal at the property",
  "GPS shows the carer away from the property",
  "Location services not working on the carer's phone",
  "The client's pin is in the wrong place",
];

/**
 * For the office: a carer who is at the client's home but can't check in
 * or out there phones in, and gets a code for this visit only. The code
 * shows once, here; it works for one check-in and one check-out and
 * expires after two hours.
 */
export function IssueOverrideCodeCard({ visitId, carerName }: { visitId: number; carerName: string | null }) {
  const issue = useIssueOverrideCode(visitId);
  const [isOpen, setIsOpen] = useState(false);
  const [preset, setPreset] = useState("");
  const [details, setDetails] = useState("");
  const [issued, setIssued] = useState<IssuedOverrideCode | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reason = [preset, details.trim()].filter(Boolean).join(" — ");

  function open() {
    setPreset("");
    setDetails("");
    setIssued(null);
    setError(null);
    setIsOpen(true);
  }

  async function handleIssue(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      setIssued(await issue.mutateAsync(reason));
    } catch (err) {
      setError(apiErrorMessage(err, "Could not issue a code. Please try again."));
    }
  }

  return (
    <Card className="mt-4">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <span>Check-in override</span>
          <Button variant="secondary" className="px-3 py-1.5" onClick={open}>
            <KeyRound className="size-4" aria-hidden /> Issue override code
          </Button>
        </div>
      </CardHeader>
      <CardBody>
        <p className="text-sm text-inksoft">
          If {carerName ?? "the carer"} is at the client's home but can't check in or out there, issue a code and read it to them. It works for
          this visit only.
        </p>
      </CardBody>

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title={issued ? "Override code" : "Issue an override code"}
        footer={
          issued ? (
            <Button onClick={() => setIsOpen(false)}>Done</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setIsOpen(false)}>
                Cancel
              </Button>
              <Button form="issue-override-form" type="submit" isLoading={issue.isPending} disabled={reason === ""}>
                Issue code
              </Button>
            </>
          )
        }
      >
        {issued ? (
          <div className="text-center">
            <p className="text-sm text-inksoft">Read this to {carerName ?? "the carer"}:</p>
            <p className="my-3 font-mono text-4xl font-bold tracking-[0.3em] text-teal">{issued.code}</p>
            <p className="text-sm text-inksoft">
              Valid until {formatTime(issued.expires_at)} for one check-in and one check-out on this visit. It won't be shown again; issue a new
              one if it's lost.
            </p>
          </div>
        ) : (
          <form id="issue-override-form" onSubmit={handleIssue}>
            {error && (
              <div className="mb-4">
                <Alert tone="danger">{error}</Alert>
              </div>
            )}
            <FormField label="Why" htmlFor="override-preset">
              <Select id="override-preset" value={preset} onChange={(e) => setPreset(e.target.value)}>
                <option value="">Choose a reason…</option>
                {COMMON_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Details (optional if you chose a reason)" htmlFor="override-details">
              <Textarea
                id="override-details"
                placeholder="e.g. Carer phoned from the front door at 08:05"
                value={details}
                onChange={(e) => setDetails(e.target.value)}
              />
            </FormField>
            <p className="text-xs text-inksoft">The reason is recorded on the visit and appears in the Manual Overrides report.</p>
          </form>
        )}
      </Modal>
    </Card>
  );
}
