import { useState, type FormEvent } from "react";
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  DataTable,
  FormField,
  Input,
  Modal,
  RowActionsMenu,
  Select,
  StatusBadge,
  Suggestions,
  Textarea,
  type Column,
} from "../../../design-system";
import { ACCESS } from "../../../lib/access";
import { apiErrorMessage } from "../../../lib/api-error";
import { useAuth } from "../../../lib/auth-context";
import { todayIso } from "../../../lib/dates";
import { formatDate, tenantSettings } from "../../../lib/preferences";
import {
  ALLERGY_SEVERITIES,
  ALLERGY_TYPES,
  type AllergySeverity,
  type AllergyType,
  type MedicalHistoryCategory,
  type MedicalHistoryEntry,
  type MedicalHistoryStatus,
  type ServiceUser,
  type ServiceUserContact,
} from "../../../lib/types";
import {
  useCreateMedicalHistoryEntry,
  useDeleteMedicalHistoryEntry,
  useMedicalHistory,
  useReviewMedicalHistory,
  useUpdateMedicalHistoryEntry,
  type MedicalHistoryEntryInput,
} from "../../medical-history/api";
import {
  ALLERGY_TYPE_LABELS,
  CATEGORY_CONFIG,
  CATEGORY_ORDER,
  FAMILY_RELATIONSHIPS,
  NO_LONGER_CURRENT,
  SEVERITY_LABELS,
  SEVERITY_TONE,
  STATUS_LABELS,
  STATUS_TONE,
  entryColumns,
  sortEntries,
} from "../../medical-history/categories";
import { downloadMedicalHistoryWord, printMedicalHistory } from "../../medical-history/medicalHistoryExport";
import { useServiceUserContacts, useUpdateServiceUser } from "../api";
import { ConditionsAndDisabilitiesCard } from "./ConditionsAndDisabilitiesCard";
import { HealthBackgroundCard } from "./HealthBackgroundCard";
import { HospitalRecordsCard } from "./HospitalRecordsCard";

/** Whether the history's last sign-off is older than the care plan review interval. */
function isReviewDue(reviewedAt: string | null): boolean {
  if (!reviewedAt) return true;
  const due = new Date(reviewedAt);
  due.setMonth(due.getMonth() + tenantSettings().care_pathway.review_interval_months);
  return due < new Date();
}

export function MedicalHistoryTab({ serviceUser }: { serviceUser: ServiceUser }) {
  const { user, hasAnyRole } = useAuth();
  const { data: entries, isLoading } = useMedicalHistory(serviceUser.id);
  const { data: contacts } = useServiceUserContacts(serviceUser.id);
  const updateEntry = useUpdateMedicalHistoryEntry(serviceUser.id);
  const deleteEntry = useDeleteMedicalHistoryEntry(serviceUser.id);

  const [editing, setEditing] = useState<{ category: MedicalHistoryCategory; entry: MedicalHistoryEntry | null } | null>(null);
  const [deleting, setDeleting] = useState<MedicalHistoryEntry | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const allEntries = entries ?? [];
  const isLead = hasAnyRole(ACCESS.CLINICAL_LEADS);
  const gps = (contacts ?? []).filter((c) => c.type === "gp");

  async function handleDelete() {
    if (!deleting) return;
    setDeleteError(null);
    try {
      await deleteEntry.mutateAsync(deleting.id);
      setDeleting(null);
    } catch (err) {
      setDeleteError(apiErrorMessage(err, "Could not remove this entry. Please try again."));
    }
  }

  async function setStatus(entry: MedicalHistoryEntry, status: "active" | "resolved") {
    setActionError(null);
    try {
      await updateEntry.mutateAsync({
        id: entry.id,
        category: entry.category,
        name: entry.name,
        status,
        ...(status === "resolved" && CATEGORY_CONFIG[entry.category].endedLabel ? { ended_on: entry.ended_on ?? todayIso() } : {}),
      });
    } catch (err) {
      setActionError(apiErrorMessage(err, "Could not update this entry. Please try again."));
    }
  }

  return (
    <div className="space-y-4">
      <ReviewCard serviceUser={serviceUser} entries={allEntries} contacts={contacts ?? []} canReview={isLead} />

      <HealthBackgroundCard serviceUser={serviceUser} gps={gps} />

      {actionError && <Alert tone="danger">{actionError}</Alert>}

      {CATEGORY_ORDER.map((category) => {
        const handlers = {
          onEdit: (entry: MedicalHistoryEntry) => setEditing({ category: entry.category, entry }),
          onResolve: (entry: MedicalHistoryEntry) => setStatus(entry, "resolved"),
          onDelete: (entry: MedicalHistoryEntry) => {
            setDeleteError(null);
            setDeleting(entry);
          },
          canDelete: (entry: MedicalHistoryEntry) => isLead || entry.recorded_by === user?.id,
        };
        // Conditions and disabilities share a card, side by side.
        if (category === "disability") return null;
        if (category === "condition") {
          return <ConditionsAndDisabilitiesCard key={category} serviceUserId={serviceUser.id} entries={allEntries} isLoading={isLoading} {...handlers} />;
        }
        return (
          <HistorySection
            key={category}
            category={category}
            serviceUser={serviceUser}
            entries={allEntries.filter((e) => e.category === category)}
            isLoading={isLoading}
            onAdd={() => setEditing({ category, entry: null })}
            onReopen={(entry) => setStatus(entry, "active")}
            {...handlers}
          />
        );
      })}

      <HospitalRecordsCard serviceUser={serviceUser} />

      {editing && (
        <EntryModal
          serviceUserId={serviceUser.id}
          category={editing.category}
          entry={editing.entry}
          onClose={() => setEditing(null)}
        />
      )}

      <ConfirmDialog
        isOpen={deleting !== null}
        title="Remove from Medical History"
        message={`Remove "${deleting?.name ?? ""}" from the medical history? Use this for something recorded in error. If it's simply no longer current, mark it as that instead so it stays part of their history.`}
        confirmLabel="Remove"
        tone="danger"
        isLoading={deleteEntry.isPending}
        error={deleteError}
        onConfirm={handleDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}

/** Who last signed the history off, whether it's due again, and the exports. */
function ReviewCard({
  serviceUser,
  entries,
  contacts,
  canReview,
}: {
  serviceUser: ServiceUser;
  entries: MedicalHistoryEntry[];
  contacts: ServiceUserContact[];
  canReview: boolean;
}) {
  const review = useReviewMedicalHistory(serviceUser.id);
  const [isConfirming, setIsConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reviewedAt = serviceUser.medical_history_reviewed_at;
  const isDue = isReviewDue(reviewedAt);

  async function handleReview() {
    setError(null);
    try {
      await review.mutateAsync();
      setIsConfirming(false);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not mark the history as reviewed. Please try again."));
    }
  }

  return (
    <Card>
      <CardBody>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <StatusBadge label={isDue ? "Review due" : "Up to date"} tone={isDue ? "warning" : "success"} />
            <span className="text-inksoft">
              {reviewedAt
                ? `Last reviewed ${formatDate(reviewedAt)}${serviceUser.medical_history_reviewed_by_name ? ` by ${serviceUser.medical_history_reviewed_by_name}` : ""}`
                : "This medical history hasn't been reviewed yet."}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => printMedicalHistory(serviceUser, entries, contacts)}>
              Print / PDF
            </Button>
            <Button variant="secondary" onClick={() => downloadMedicalHistoryWord(serviceUser, entries, contacts)}>
              Download Word
            </Button>
            {canReview && (
              <Button
                onClick={() => {
                  setError(null);
                  setIsConfirming(true);
                }}
              >
                Mark as Reviewed
              </Button>
            )}
          </div>
        </div>
      </CardBody>

      <ConfirmDialog
        isOpen={isConfirming}
        title="Mark Medical History as Reviewed"
        message={`Confirm you've gone through ${serviceUser.first_name}'s medical history and it's complete and up to date. It will be stamped with your name and today's date.`}
        confirmLabel="Mark as Reviewed"
        isLoading={review.isPending}
        error={error}
        onConfirm={handleReview}
        onCancel={() => setIsConfirming(false)}
      />
    </Card>
  );
}

/**
 * "None recorded" and "none" aren't the same thing for allergies — this
 * shows which it is, and lets staff confirm (or undo) no known allergies.
 */
function AllergyStatus({ serviceUser, hasCurrentAllergies }: { serviceUser: ServiceUser; hasCurrentAllergies: boolean }) {
  const updateServiceUser = useUpdateServiceUser(serviceUser.id);
  const [error, setError] = useState<string | null>(null);

  if (hasCurrentAllergies) return null;

  async function setNoKnownAllergies(value: boolean) {
    setError(null);
    try {
      await updateServiceUser.mutateAsync({ no_known_allergies: value });
    } catch (err) {
      setError(apiErrorMessage(err, "Could not update allergy status. Please try again."));
    }
  }

  return (
    <div className="mb-3 space-y-2">
      {error && <Alert tone="danger">{error}</Alert>}
      {serviceUser.no_known_allergies ? (
        <Alert tone="success">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>No known allergies — confirmed.</span>
            <button
              type="button"
              className="font-medium underline"
              onClick={() => setNoKnownAllergies(false)}
              disabled={updateServiceUser.isPending}
            >
              Undo
            </button>
          </div>
        </Alert>
      ) : (
        <Alert tone="warning" title="Allergy status not recorded">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Add any allergies below, or confirm they have none. Medication shouldn't be given until this is known.</span>
            <Button variant="secondary" onClick={() => setNoKnownAllergies(true)} isLoading={updateServiceUser.isPending}>
              Confirm No Known Allergies
            </Button>
          </div>
        </Alert>
      )}
    </div>
  );
}

function HistorySection({
  category,
  serviceUser,
  entries,
  isLoading,
  onAdd,
  onEdit,
  onResolve,
  onReopen,
  onDelete,
  canDelete,
}: {
  category: MedicalHistoryCategory;
  serviceUser: ServiceUser;
  entries: MedicalHistoryEntry[];
  isLoading: boolean;
  onAdd: () => void;
  onEdit: (entry: MedicalHistoryEntry) => void;
  onResolve: (entry: MedicalHistoryEntry) => void;
  onReopen: (entry: MedicalHistoryEntry) => void;
  onDelete: (entry: MedicalHistoryEntry) => void;
  canDelete: (entry: MedicalHistoryEntry) => boolean;
}) {
  const config = CATEGORY_CONFIG[category];
  const rows = sortEntries(entries);

  const columns: Column<MedicalHistoryEntry>[] = [
    ...entryColumns(config).map((column) => ({
      key: column.key,
      header: column.label,
      render: (entry: MedicalHistoryEntry) => {
        if (column.key === "name") {
          const isPast = config.isAllergy && entry.status === "resolved";
          return (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={`font-medium ${isPast ? "text-inksoft" : "text-ink"}`}>{entry.name}</span>
              {isPast && <StatusBadge label={NO_LONGER_CURRENT} tone="neutral" />}
            </span>
          );
        }
        if (column.key === "status" && entry.status) {
          return <StatusBadge label={STATUS_LABELS[entry.status]} tone={STATUS_TONE[entry.status]} />;
        }
        if (column.key === "severity" && entry.severity) {
          return <StatusBadge label={SEVERITY_LABELS[entry.severity]} tone={SEVERITY_TONE[entry.severity]} />;
        }
        if (column.key === "notes" || column.key === "reaction") {
          return <span className="block max-w-xs whitespace-pre-line">{column.text(entry)}</span>;
        }
        return column.text(entry);
      },
    })),
    {
      key: "actions",
      header: "",
      render: (entry) => (
        <RowActionsMenu
          label={`Actions for ${entry.name}`}
          actions={[
            { label: "Edit", onClick: () => onEdit(entry) },
            {
              label: config.isAllergy ? "No longer current" : "Mark resolved",
              onClick: () => onResolve(entry),
              hidden: !(config.statuses || config.isAllergy) || entry.status === "resolved",
            },
            { label: "Mark as current", onClick: () => onReopen(entry), hidden: !config.isAllergy || entry.status !== "resolved" },
            { label: "Remove", tone: "danger", onClick: () => onDelete(entry), hidden: !canDelete(entry) },
          ]}
        />
      ),
    },
  ];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <span>
            {config.title}
            {entries.length > 0 && <span className="ml-2 text-sm font-normal text-inksoft">{entries.length}</span>}
          </span>
          <Button variant="secondary" onClick={onAdd}>
            Add {config.noun}
          </Button>
        </div>
      </CardHeader>
      <CardBody>
        {category === "allergy" && !isLoading && (
          <AllergyStatus serviceUser={serviceUser} hasCurrentAllergies={entries.some((e) => e.status !== "resolved")} />
        )}
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(entry) => entry.id}
          isLoading={isLoading}
          emptyMessage={config.emptyMessage}
        />
      </CardBody>
    </Card>
  );
}

interface EntryDraft {
  name: string;
  status: MedicalHistoryStatus;
  severity: AllergySeverity | "";
  allergy_type: AllergyType | "";
  reaction: string;
  relationship: string;
  started_on: string;
  ended_on: string;
  provider: string;
  notes: string;
}

function EntryModal({
  serviceUserId,
  category,
  entry,
  onClose,
}: {
  serviceUserId: number;
  category: MedicalHistoryCategory;
  entry: MedicalHistoryEntry | null;
  onClose: () => void;
}) {
  const config = CATEGORY_CONFIG[category];
  const createEntry = useCreateMedicalHistoryEntry(serviceUserId);
  const updateEntry = useUpdateMedicalHistoryEntry(serviceUserId);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<EntryDraft>({
    name: entry?.name ?? "",
    status: entry?.status ?? "active",
    severity: entry?.severity ?? "",
    allergy_type: entry?.allergy_type ?? "",
    reaction: entry?.reaction ?? "",
    relationship: entry?.relationship ?? "",
    started_on: entry?.started_on ?? "",
    ended_on: entry?.ended_on ?? "",
    provider: entry?.provider ?? "",
    notes: entry?.notes ?? "",
  });

  const showEnded = Boolean(config.endedLabel) && (!config.endedWhenResolved || draft.status === "resolved");
  const isSaving = createEntry.isPending || updateEntry.isPending;
  const title = `${entry ? "Edit" : "Add"} ${config.noun}`;
  const suggestions = config.suggestions ? tenantSettings().reference_data[config.suggestions] : null;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    // Only what this category records — the API clears the rest anyway.
    const input: MedicalHistoryEntryInput = {
      category,
      name: draft.name.trim(),
      // Left out, not blanked, where there's no field for it: editing an
      // allergy mustn't bring back one that's no longer current.
      ...(config.statuses ? { status: draft.status } : {}),
      ...(config.startedLabel ? { started_on: draft.started_on || null } : {}),
      severity: config.isAllergy ? draft.severity || null : null,
      allergy_type: config.isAllergy ? draft.allergy_type || null : null,
      reaction: config.isAllergy ? draft.reaction || null : null,
      relationship: config.relationshipLabel ? draft.relationship || null : null,
      ended_on: showEnded ? draft.ended_on || null : null,
      provider: config.providerLabel ? draft.provider || null : null,
      notes: draft.notes || null,
    };

    try {
      if (entry) {
        await updateEntry.mutateAsync({ id: entry.id, ...input });
      } else {
        await createEntry.mutateAsync(input);
      }
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save this entry. Please try again."));
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button form="medical-history-entry-form" type="submit" isLoading={isSaving}>
            Save
          </Button>
        </>
      }
    >
      <form id="medical-history-entry-form" onSubmit={handleSubmit}>
        {error && (
          <div className="mb-4">
            <Alert tone="danger">{error}</Alert>
          </div>
        )}
        <FormField label={config.nameLabel} htmlFor="mh-name">
          <Input
            id="mh-name"
            required
            maxLength={255}
            list={suggestions ? "mh-name-options" : undefined}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
          {suggestions && <Suggestions id="mh-name-options" items={suggestions} />}
        </FormField>

        {config.isAllergy && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Type" htmlFor="mh-allergy-type">
              <Select
                id="mh-allergy-type"
                value={draft.allergy_type}
                onChange={(e) => setDraft({ ...draft, allergy_type: e.target.value as AllergyType | "" })}
              >
                <option value="">Not recorded</option>
                {ALLERGY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ALLERGY_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Severity" htmlFor="mh-severity">
              <Select
                id="mh-severity"
                value={draft.severity}
                onChange={(e) => setDraft({ ...draft, severity: e.target.value as AllergySeverity | "" })}
              >
                <option value="">Not recorded</option>
                {ALLERGY_SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {SEVERITY_LABELS[s]}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
        )}
        {config.isAllergy && (
          <FormField label="Reaction" htmlFor="mh-reaction">
            <Textarea
              id="mh-reaction"
              rows={2}
              placeholder="What happens — e.g. rash, swelling, difficulty breathing"
              value={draft.reaction}
              onChange={(e) => setDraft({ ...draft, reaction: e.target.value })}
            />
          </FormField>
        )}

        {config.statuses && (
          <FormField label="Status" htmlFor="mh-status">
            <Select
              id="mh-status"
              value={draft.status}
              onChange={(e) => setDraft({ ...draft, status: e.target.value as MedicalHistoryStatus })}
            >
              {config.statuses.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </FormField>
        )}

        {config.relationshipLabel && (
          <FormField label={config.relationshipLabel} htmlFor="mh-relationship">
            <Input
              id="mh-relationship"
              list="mh-relationship-options"
              value={draft.relationship}
              onChange={(e) => setDraft({ ...draft, relationship: e.target.value })}
            />
            <Suggestions id="mh-relationship-options" items={FAMILY_RELATIONSHIPS} />
          </FormField>
        )}

        {(config.startedLabel || showEnded) && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {config.startedLabel && (
              <FormField label={config.startedLabel} htmlFor="mh-started">
                <Input
                  id="mh-started"
                  type="date"
                  max={todayIso()}
                  value={draft.started_on}
                  onChange={(e) => setDraft({ ...draft, started_on: e.target.value })}
                />
              </FormField>
            )}
            {showEnded && config.endedLabel && (
              <FormField label={config.endedLabel} htmlFor="mh-ended">
                <Input
                  id="mh-ended"
                  type="date"
                  min={draft.started_on || undefined}
                  value={draft.ended_on}
                  onChange={(e) => setDraft({ ...draft, ended_on: e.target.value })}
                />
              </FormField>
            )}
          </div>
        )}

        {config.providerLabel && (
          <FormField label={config.providerLabel} htmlFor="mh-provider">
            <Input
              id="mh-provider"
              maxLength={255}
              value={draft.provider}
              onChange={(e) => setDraft({ ...draft, provider: e.target.value })}
            />
          </FormField>
        )}

        <FormField label={config.notesLabel} htmlFor="mh-notes">
          <Textarea id="mh-notes" rows={2} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
        </FormField>

        {entry && (
          <p className="text-xs text-inksoft">
            Recorded {formatDate(entry.created_at)}
            {entry.recorded_by_name ? ` by ${entry.recorded_by_name}` : ""}
          </p>
        )}
      </form>
    </Modal>
  );
}
