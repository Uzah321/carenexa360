import { useState, type FormEvent } from "react";
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  DataTable,
  EmptyState,
  FormField,
  Input,
  Modal,
  RowActionsMenu,
  Select,
  StatusBadge,
  Textarea,
  type Column,
} from "../../../design-system";
import { ACCESS } from "../../../lib/access";
import { apiErrorMessage } from "../../../lib/api-error";
import { useAuth } from "../../../lib/auth-context";
import { todayIso } from "../../../lib/dates";
import { formatDate } from "../../../lib/preferences";
import type { ServiceUser } from "../../../lib/types";
import {
  CONSENT_DECISION_LABELS,
  CONSENT_GIVEN_BY_LABELS,
  CONSENT_TYPE_LABELS,
  FUNCTIONAL_TEST,
  mcaOutcome,
  useConsentRecords,
  useMcaAssessments,
  useRemoveConsentRecord,
  useRemoveMcaAssessment,
  useSaveConsentRecord,
  useSaveMcaAssessment,
  type ConsentDecision,
  type ConsentGivenBy,
  type ConsentRecord,
  type ConsentRecordInput,
  type ConsentType,
  type FunctionalAbility,
  type McaAssessment,
  type McaAssessmentInput,
} from "../../consent/api";
import { useUpdateServiceUser } from "../api";
import { EditableCard, TextBlock } from "./ProfileCards";

const DECISION_TONE: Record<ConsentDecision, "success" | "danger" | "warning" | "info"> = {
  given: "success",
  refused: "danger",
  withdrawn: "warning",
  best_interests: "info",
};

function isOverdue(reviewDate: string | null): boolean {
  return Boolean(reviewDate && reviewDate < todayIso());
}

function ReviewDate({ value }: { value: string | null }) {
  if (!value) return <span className="text-inksoft">—</span>;
  return isOverdue(value) ? <StatusBadge label={`Overdue ${formatDate(value)}`} tone="danger" /> : <>{formatDate(value)}</>;
}

/** Consent decisions and Mental Capacity Act assessments for the client. */
export function ConsentTab({ serviceUser }: { serviceUser: ServiceUser }) {
  return (
    <div className="space-y-4">
      <ConsentRecordsCard serviceUserId={serviceUser.id} />
      <McaAssessmentsCard serviceUserId={serviceUser.id} />
      <ConsentNotesCard serviceUser={serviceUser} />
    </div>
  );
}

// ---- Consent ---------------------------------------------------------------

const EMPTY_CONSENT: ConsentRecordInput = {
  consent_type: "care_and_support",
  description: "",
  decision: "given",
  given_by: "client",
  given_by_name: "",
  decision_date: todayIso(),
  review_date: "",
  notes: "",
};

function ConsentRecordsCard({ serviceUserId }: { serviceUserId: number }) {
  const { hasAnyRole } = useAuth();
  const { data: records, isLoading } = useConsentRecords(serviceUserId);
  const save = useSaveConsentRecord(serviceUserId);
  const remove = useRemoveConsentRecord(serviceUserId);
  const [editing, setEditing] = useState<ConsentRecord | "new" | null>(null);
  const [draft, setDraft] = useState<ConsentRecordInput>(EMPTY_CONSENT);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ConsentRecord | null>(null);
  const canRemove = hasAnyRole(ACCESS.CARE_LEADS);

  function open(record: ConsentRecord | null) {
    setDraft(
      record
        ? {
            consent_type: record.consent_type,
            description: record.description ?? "",
            decision: record.decision,
            given_by: record.given_by,
            given_by_name: record.given_by_name ?? "",
            decision_date: record.decision_date,
            review_date: record.review_date ?? "",
            notes: record.notes ?? "",
          }
        : { ...EMPTY_CONSENT, decision_date: todayIso() },
    );
    setError(null);
    setEditing(record ?? "new");
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const blank = (v: string | null) => (v && v.trim() ? v.trim() : null);
    try {
      await save.mutateAsync({
        id: editing === "new" || editing === null ? null : editing.id,
        input: {
          ...draft,
          description: blank(draft.description),
          given_by_name: draft.given_by === "client" ? null : blank(draft.given_by_name),
          review_date: blank(draft.review_date),
          notes: blank(draft.notes),
        },
      });
      setEditing(null);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save this consent record. Please try again."));
    }
  }

  const columns: Column<ConsentRecord>[] = [
    {
      key: "type",
      header: "Consent for",
      render: (row) => (
        <div>
          <div className="font-medium text-ink">{CONSENT_TYPE_LABELS[row.consent_type]}</div>
          {row.description && <div className="text-xs text-inksoft">{row.description}</div>}
        </div>
      ),
    },
    { key: "decision", header: "Decision", render: (row) => <StatusBadge label={CONSENT_DECISION_LABELS[row.decision]} tone={DECISION_TONE[row.decision]} /> },
    {
      key: "by",
      header: "Given by",
      render: (row) => (row.given_by === "client" ? "The client" : `${row.given_by_name ?? "—"} (${CONSENT_GIVEN_BY_LABELS[row.given_by]})`),
    },
    { key: "date", header: "Date", render: (row) => formatDate(row.decision_date) },
    { key: "review", header: "Review", render: (row) => <ReviewDate value={row.review_date} /> },
    {
      key: "actions",
      header: "",
      render: (row) => (
        <RowActionsMenu
          label="Consent record actions"
          actions={[
            { label: "Edit", onClick: () => open(row) },
            { label: "Remove", onClick: () => setRemoving(row), tone: "danger", hidden: !canRemove },
          ]}
        />
      ),
    },
  ];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <span>Consent</span>
          <Button variant="secondary" className="px-3 py-1.5" onClick={() => open(null)}>
            Record consent
          </Button>
        </div>
      </CardHeader>
      <CardBody>
        {!isLoading && (records ?? []).length === 0 ? (
          <EmptyState message="No consent decisions recorded yet." />
        ) : (
          <DataTable columns={columns} rows={records ?? []} rowKey={(row) => row.id} isLoading={isLoading} />
        )}
      </CardBody>

      <Modal
        isOpen={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" ? "Record consent" : "Edit consent record"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button form="consent-form" type="submit" isLoading={save.isPending}>
              Save
            </Button>
          </>
        }
      >
        <form id="consent-form" onSubmit={handleSave}>
          {error && (
            <div className="mb-4">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Consent for" htmlFor="consent-type">
              <Select id="consent-type" value={draft.consent_type} onChange={(e) => setDraft({ ...draft, consent_type: e.target.value as ConsentType })}>
                {(Object.keys(CONSENT_TYPE_LABELS) as ConsentType[]).map((key) => (
                  <option key={key} value={key}>
                    {CONSENT_TYPE_LABELS[key]}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Decision" htmlFor="consent-decision">
              <Select id="consent-decision" value={draft.decision} onChange={(e) => setDraft({ ...draft, decision: e.target.value as ConsentDecision })}>
                {(Object.keys(CONSENT_DECISION_LABELS) as ConsentDecision[]).map((key) => (
                  <option key={key} value={key}>
                    {CONSENT_DECISION_LABELS[key]}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <FormField label="What it covers" htmlFor="consent-description">
            <Textarea
              id="consent-description"
              placeholder="e.g. Carers may prompt and administer tablets from the blister pack"
              value={draft.description ?? ""}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            />
          </FormField>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Given by" htmlFor="consent-given-by">
              <Select id="consent-given-by" value={draft.given_by} onChange={(e) => setDraft({ ...draft, given_by: e.target.value as ConsentGivenBy })}>
                {(Object.keys(CONSENT_GIVEN_BY_LABELS) as ConsentGivenBy[]).map((key) => (
                  <option key={key} value={key}>
                    {CONSENT_GIVEN_BY_LABELS[key]}
                  </option>
                ))}
              </Select>
            </FormField>
            {draft.given_by !== "client" && (
              <FormField label="Their name" htmlFor="consent-given-by-name">
                <Input
                  id="consent-given-by-name"
                  required
                  value={draft.given_by_name ?? ""}
                  onChange={(e) => setDraft({ ...draft, given_by_name: e.target.value })}
                />
              </FormField>
            )}
            <FormField label="Date" htmlFor="consent-date">
              <Input id="consent-date" type="date" required value={draft.decision_date} onChange={(e) => setDraft({ ...draft, decision_date: e.target.value })} />
            </FormField>
            <FormField label="Review by" htmlFor="consent-review">
              <Input id="consent-review" type="date" value={draft.review_date ?? ""} onChange={(e) => setDraft({ ...draft, review_date: e.target.value })} />
            </FormField>
          </div>
          <FormField label="Notes" htmlFor="consent-notes">
            <Textarea id="consent-notes" value={draft.notes ?? ""} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
          </FormField>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(removing)}
        title="Remove consent record"
        message="Remove this consent record? Use this only for one recorded in error — a changed decision is better recorded as a new entry."
        confirmLabel="Remove"
        tone="danger"
        isLoading={remove.isPending}
        onConfirm={async () => {
          if (removing) await remove.mutateAsync(removing.id);
          setRemoving(null);
        }}
        onCancel={() => setRemoving(null)}
      />
    </Card>
  );
}

// ---- Mental Capacity Act ---------------------------------------------------

type McaDraft = Omit<McaAssessmentInput, "impairment"> & { impairment: boolean | null };

function emptyMca(assessorName: string): McaDraft {
  return {
    decision: "",
    assessed_on: todayIso(),
    assessor_name: assessorName,
    impairment: null,
    impairment_details: "",
    understands: null,
    retains: null,
    weighs: null,
    communicates: null,
    support_given: "",
    best_interests_decision: "",
    people_consulted: "",
    review_date: "",
    notes: "",
  };
}

function YesNo({ name, value, onChange }: { name: string; value: boolean | null; onChange: (value: boolean) => void }) {
  return (
    <div className="flex shrink-0 gap-1.5" role="radiogroup">
      {[
        { label: "Yes", v: true },
        { label: "No", v: false },
      ].map(({ label, v }) => (
        <label
          key={label}
          className={`cursor-pointer rounded-lg border px-3 py-1 text-sm font-medium transition-colors duration-150 ${
            value === v ? (v ? "border-teal bg-tealtint text-teal" : "border-coral bg-coraltint text-coral") : "border-line text-inksoft hover:text-ink"
          }`}
        >
          <input type="radio" name={name} className="sr-only" checked={value === v} onChange={() => onChange(v)} />
          {label}
        </label>
      ))}
    </div>
  );
}

function McaAssessmentsCard({ serviceUserId }: { serviceUserId: number }) {
  const { user, hasAnyRole } = useAuth();
  const { data: assessments, isLoading } = useMcaAssessments(serviceUserId);
  const save = useSaveMcaAssessment(serviceUserId);
  const remove = useRemoveMcaAssessment(serviceUserId);
  const [editing, setEditing] = useState<McaAssessment | "new" | null>(null);
  const [draft, setDraft] = useState<McaDraft>(emptyMca(user?.name ?? ""));
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<McaAssessment | null>(null);
  const canRemove = hasAnyRole(ACCESS.CARE_LEADS);

  const outcome = draft.impairment === null ? null : mcaOutcome({ ...draft, impairment: draft.impairment });

  function open(assessment: McaAssessment | null) {
    setDraft(
      assessment
        ? {
            decision: assessment.decision,
            assessed_on: assessment.assessed_on,
            assessor_name: assessment.assessor_name,
            impairment: assessment.impairment,
            impairment_details: assessment.impairment_details ?? "",
            understands: assessment.understands,
            retains: assessment.retains,
            weighs: assessment.weighs,
            communicates: assessment.communicates,
            support_given: assessment.support_given ?? "",
            best_interests_decision: assessment.best_interests_decision ?? "",
            people_consulted: assessment.people_consulted ?? "",
            review_date: assessment.review_date ?? "",
            notes: assessment.notes ?? "",
          }
        : emptyMca(user?.name ?? ""),
    );
    setError(null);
    setEditing(assessment ?? "new");
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (draft.impairment === null) {
      setError("Answer stage 1: is there an impairment of, or disturbance in, the mind or brain?");
      return;
    }
    const blank = (v: string | null) => (v && v.trim() ? v.trim() : null);
    try {
      await save.mutateAsync({
        id: editing === "new" || editing === null ? null : editing.id,
        input: {
          ...draft,
          impairment: draft.impairment,
          impairment_details: blank(draft.impairment_details),
          support_given: blank(draft.support_given),
          best_interests_decision: outcome === "lacks_capacity" ? blank(draft.best_interests_decision) : null,
          people_consulted: outcome === "lacks_capacity" ? blank(draft.people_consulted) : null,
          review_date: blank(draft.review_date),
          notes: blank(draft.notes),
        },
      });
      setEditing(null);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save this assessment. Please try again."));
    }
  }

  const columns: Column<McaAssessment>[] = [
    { key: "decision", header: "Decision assessed", render: (row) => <span className="font-medium text-ink">{row.decision}</span> },
    {
      key: "outcome",
      header: "Outcome",
      render: (row) =>
        row.outcome === "has_capacity" ? (
          <StatusBadge label="Has capacity" tone="success" />
        ) : (
          <StatusBadge label="Lacks capacity" tone="danger" />
        ),
    },
    { key: "assessed", header: "Assessed", render: (row) => `${formatDate(row.assessed_on)} · ${row.assessor_name}` },
    { key: "review", header: "Review", render: (row) => <ReviewDate value={row.review_date} /> },
    {
      key: "actions",
      header: "",
      render: (row) => (
        <RowActionsMenu
          label="Assessment actions"
          actions={[
            { label: "View / edit", onClick: () => open(row) },
            { label: "Remove", onClick: () => setRemoving(row), tone: "danger", hidden: !canRemove },
          ]}
        />
      ),
    },
  ];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <div>
            <span>Mental Capacity Act assessments</span>
            <p className="mt-0.5 text-xs font-normal text-inksoft">One assessment per decision. Capacity is presumed unless shown otherwise.</p>
          </div>
          <Button variant="secondary" className="px-3 py-1.5" onClick={() => open(null)}>
            New assessment
          </Button>
        </div>
      </CardHeader>
      <CardBody>
        {!isLoading && (assessments ?? []).length === 0 ? (
          <EmptyState message="No capacity assessments recorded yet." />
        ) : (
          <DataTable columns={columns} rows={assessments ?? []} rowKey={(row) => row.id} isLoading={isLoading} />
        )}
      </CardBody>

      <Modal
        isOpen={editing !== null}
        onClose={() => setEditing(null)}
        size="wide"
        title={editing === "new" ? "New capacity assessment" : "Capacity assessment"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button form="mca-form" type="submit" isLoading={save.isPending}>
              Save
            </Button>
          </>
        }
      >
        <form id="mca-form" onSubmit={handleSave}>
          {error && (
            <div className="mb-4">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}
          <FormField label="The specific decision being assessed" htmlFor="mca-decision">
            <Textarea
              id="mca-decision"
              required
              placeholder="e.g. Whether to accept carers' support with medication"
              value={draft.decision}
              onChange={(e) => setDraft({ ...draft, decision: e.target.value })}
            />
          </FormField>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField label="Assessed on" htmlFor="mca-date">
              <Input id="mca-date" type="date" required max={todayIso()} value={draft.assessed_on} onChange={(e) => setDraft({ ...draft, assessed_on: e.target.value })} />
            </FormField>
            <FormField label="Assessor" htmlFor="mca-assessor">
              <Input id="mca-assessor" required value={draft.assessor_name} onChange={(e) => setDraft({ ...draft, assessor_name: e.target.value })} />
            </FormField>
            <FormField label="Review by" htmlFor="mca-review">
              <Input id="mca-review" type="date" value={draft.review_date ?? ""} onChange={(e) => setDraft({ ...draft, review_date: e.target.value })} />
            </FormField>
          </div>

          <div className="mb-4 rounded-lg border border-line p-3">
            <p className="mb-2 text-sm font-semibold text-ink">Stage 1</p>
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm text-ink">Is there an impairment of, or disturbance in the functioning of, the person's mind or brain?</p>
              <YesNo name="impairment" value={draft.impairment} onChange={(v) => setDraft({ ...draft, impairment: v })} />
            </div>
            {draft.impairment && (
              <div className="mt-2">
                <FormField label="What is it, and what is it based on?" htmlFor="mca-impairment">
                  <Textarea
                    id="mca-impairment"
                    value={draft.impairment_details ?? ""}
                    onChange={(e) => setDraft({ ...draft, impairment_details: e.target.value })}
                  />
                </FormField>
              </div>
            )}
          </div>

          {draft.impairment && (
            <div className="mb-4 rounded-lg border border-line p-3">
              <p className="mb-2 text-sm font-semibold text-ink">Stage 2 — with support, can the person:</p>
              <div className="divide-y divide-line">
                {FUNCTIONAL_TEST.map(({ key, question }) => (
                  <div key={key} className="flex items-center justify-between gap-3 py-2">
                    <p className="text-sm text-ink">{question}</p>
                    <YesNo name={key} value={draft[key as FunctionalAbility]} onChange={(v) => setDraft({ ...draft, [key]: v })} />
                  </div>
                ))}
              </div>
              <div className="mt-2">
                <FormField label="Support given to help them decide" htmlFor="mca-support">
                  <Textarea
                    id="mca-support"
                    placeholder="e.g. Explained at a time of day they're most alert, with pictures, daughter present"
                    value={draft.support_given ?? ""}
                    onChange={(e) => setDraft({ ...draft, support_given: e.target.value })}
                  />
                </FormField>
              </div>
            </div>
          )}

          {outcome && (
            <div className="mb-4">
              <Alert tone={outcome === "has_capacity" ? "success" : "warning"} title={outcome === "has_capacity" ? "Has capacity for this decision" : "Lacks capacity for this decision"}>
                {outcome === "has_capacity"
                  ? "They make this decision themselves, even one others think unwise."
                  : "Record the decision made in their best interests, and who was consulted."}
              </Alert>
            </div>
          )}

          {outcome === "lacks_capacity" && (
            <>
              <FormField label="Best-interests decision" htmlFor="mca-best-interests">
                <Textarea
                  id="mca-best-interests"
                  required
                  value={draft.best_interests_decision ?? ""}
                  onChange={(e) => setDraft({ ...draft, best_interests_decision: e.target.value })}
                />
              </FormField>
              <FormField label="People consulted" htmlFor="mca-consulted">
                <Textarea
                  id="mca-consulted"
                  placeholder="Family, attorney, GP, IMCA…"
                  value={draft.people_consulted ?? ""}
                  onChange={(e) => setDraft({ ...draft, people_consulted: e.target.value })}
                />
              </FormField>
            </>
          )}
          <FormField label="Notes" htmlFor="mca-notes">
            <Textarea id="mca-notes" value={draft.notes ?? ""} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
          </FormField>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(removing)}
        title="Remove assessment"
        message="Remove this capacity assessment? Use this only for one recorded in error."
        confirmLabel="Remove"
        tone="danger"
        isLoading={remove.isPending}
        onConfirm={async () => {
          if (removing) await remove.mutateAsync(removing.id);
          setRemoving(null);
        }}
        onCancel={() => setRemoving(null)}
      />
    </Card>
  );
}

/** The free-text capacity and consent notes that used to sit in Care Notes. */
function ConsentNotesCard({ serviceUser }: { serviceUser: ServiceUser }) {
  const update = useUpdateServiceUser(serviceUser.id);
  const [isOpen, setIsOpen] = useState(false);
  const [notes, setNotes] = useState(serviceUser.capacity_consent_notes ?? "");
  const [error, setError] = useState<string | null>(null);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await update.mutateAsync({ capacity_consent_notes: notes.trim() || null });
      setIsOpen(false);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save these notes. Please try again."));
    }
  }

  return (
    <EditableCard
      title="General capacity and consent notes"
      formId="consent-notes-form"
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (open) {
          setNotes(serviceUser.capacity_consent_notes ?? "");
          setError(null);
        }
        setIsOpen(open);
      }}
      isSaving={update.isPending}
      error={error}
      onSubmit={handleSave}
      form={
        <FormField label="Notes" htmlFor="consent-general-notes">
          <Textarea id="consent-general-notes" rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </FormField>
      }
    >
      <dl>
        <TextBlock label="Notes" value={serviceUser.capacity_consent_notes} empty="None recorded" />
      </dl>
    </EditableCard>
  );
}
