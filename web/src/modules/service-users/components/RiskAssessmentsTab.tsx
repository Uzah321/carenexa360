import { ArrowLeft, Plus } from "lucide-react";
import { lazy, Suspense, useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  ConfirmDialog,
  DataTable,
  Drawer,
  FormField,
  Input,
  RowActionsMenu,
  StatusBadge,
  Textarea,
  type Column,
} from "../../../design-system";
import { ACCESS } from "../../../lib/access";
import { apiErrorMessage, apiFieldErrors } from "../../../lib/api-error";
import { useAuth } from "../../../lib/auth-context";
import { formatDate, formatDateTime } from "../../../lib/preferences";
import { sanitizeDocument } from "../../../lib/richText";
import type { RiskAssessment, ServiceUser } from "../../../lib/types";
import {
  downloadRiskAssessmentPdf,
  useArchiveRiskAssessment,
  useRiskAssessment,
  useRiskAssessments,
  useRiskAssessmentVersions,
  useSaveRiskAssessment,
} from "../../risk-assessments/api";
import { printRiskAssessment, type PrintableRiskAssessment } from "../../risk-assessments/printRiskAssessment";

const DocumentEditor = lazy(() => import("../../../design-system/form/DocumentEditor"));

type View = { kind: "list" } | { kind: "new" } | { kind: "open"; id: number } | { kind: "edit"; id: number };

const asPrintable = (assessment: RiskAssessment): PrintableRiskAssessment => ({
  ...assessment,
  saved_at: assessment.updated_at,
  saved_by_name: assessment.updated_by_name,
});

/**
 * The client's risk assessments, as many as they need: a name, triggers and management for each,
 * and a written report. Separate from the Assessments tab (filled-in
 * templates) and from the risks inside their care plan.
 */
export function RiskAssessmentsTab({ serviceUser, onDirtyChange }: { serviceUser: ServiceUser; onDirtyChange: (isDirty: boolean) => void }) {
  const [view, setView] = useState<View>({ kind: "list" });

  switch (view.kind) {
    case "new":
      return (
        <RiskAssessmentForm
          serviceUserId={serviceUser.id}
          existing={null}
          onDirtyChange={onDirtyChange}
          onCancel={() => setView({ kind: "list" })}
          onSaved={(id) => setView({ kind: "open", id })}
        />
      );
    case "open":
    case "edit":
      return (
        <OpenRiskAssessment
          key={view.id}
          id={view.id}
          serviceUser={serviceUser}
          isEditing={view.kind === "edit"}
          onEdit={() => setView({ kind: "edit", id: view.id })}
          onRead={() => setView({ kind: "open", id: view.id })}
          onBack={() => setView({ kind: "list" })}
          onNew={() => setView({ kind: "new" })}
          onDirtyChange={onDirtyChange}
        />
      );
    default:
      return (
        <RiskAssessmentsList
          serviceUser={serviceUser}
          onNew={() => setView({ kind: "new" })}
          onOpen={(id) => setView({ kind: "open", id })}
          onEdit={(id) => setView({ kind: "edit", id })}
        />
      );
  }
}

function RiskAssessmentsList({
  serviceUser,
  onNew,
  onOpen,
  onEdit,
}: {
  serviceUser: ServiceUser;
  onNew: () => void;
  onOpen: (id: number) => void;
  onEdit: (id: number) => void;
}) {
  const { user, hasAnyRole } = useAuth();
  const { data, isLoading } = useRiskAssessments(serviceUser.id);
  const archive = useArchiveRiskAssessment(serviceUser.id);
  const [showArchived, setShowArchived] = useState(false);
  const [archiving, setArchiving] = useState<RiskAssessment | null>(null);
  const [historyOf, setHistoryOf] = useState<RiskAssessment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  const all = data ?? [];
  const archivedCount = all.filter((assessment) => assessment.archived_at).length;
  const rows = all.filter((assessment) => showArchived || !assessment.archived_at);
  const canArchive = (assessment: RiskAssessment) => hasAnyRole(ACCESS.CLINICAL_LEADS) || assessment.created_by === user?.id;

  async function attempt(action: () => Promise<unknown>, failure: string) {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(apiErrorMessage(err, failure));
    }
  }

  async function confirmArchive() {
    if (!archiving) return;
    setArchiveError(null);
    try {
      await archive.mutateAsync({ id: archiving.id, archived: true });
      setArchiving(null);
    } catch (err) {
      setArchiveError(apiErrorMessage(err, "Could not archive this risk assessment. Please try again."));
    }
  }

  const columns: Column<RiskAssessment>[] = [
    {
      key: "name",
      header: "Risk name",
      render: (row) => (
        <span className="flex flex-wrap items-center gap-2">
          <button type="button" className="text-left font-medium text-teal hover:text-teal/80" onClick={() => onOpen(row.id)}>
            {row.risk_name}
          </button>
          {row.archived_at && <StatusBadge label="Archived" tone="neutral" />}
        </span>
      ),
    },
    { key: "triggers", header: "Risk triggers", render: (row) => <span className="line-clamp-2 max-w-xs whitespace-pre-line">{row.risk_triggers}</span> },
    { key: "management", header: "Risk management", render: (row) => <span className="line-clamp-2 max-w-xs whitespace-pre-line">{row.risk_management}</span> },
    {
      key: "updated",
      header: "Last saved",
      render: (row) => (
        <>
          {formatDate(row.updated_at)}
          <span className="block text-xs text-inksoft">
            Version {row.version}
            {row.updated_by_name ? `, ${row.updated_by_name}` : ""}
          </span>
        </>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "w-12 text-right",
      render: (row) => (
        <RowActionsMenu
          label={`Actions for ${row.risk_name}`}
          actions={[
            { label: "Open", onClick: () => onOpen(row.id) },
            { label: "Edit", onClick: () => onEdit(row.id), hidden: Boolean(row.archived_at) },
            { label: "Version history", onClick: () => setHistoryOf(row) },
            {
              label: "Download PDF",
              onClick: () => void attempt(() => downloadRiskAssessmentPdf(row.id), "Could not create the PDF. Please try again."),
            },
            {
              label: "Archive",
              tone: "danger",
              onClick: () => {
                setArchiveError(null);
                setArchiving(row);
              },
              hidden: Boolean(row.archived_at) || !canArchive(row),
            },
            {
              label: "Restore",
              onClick: () => void attempt(() => archive.mutateAsync({ id: row.id, archived: false }), "Could not restore this risk assessment. Please try again."),
              hidden: !row.archived_at || !canArchive(row),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>
            Risk Assessments
            {all.length > archivedCount && <span className="ml-2 text-sm text-inksoft">{all.length - archivedCount}</span>}
          </span>
          <div className="flex items-center gap-4">
            {archivedCount > 0 && (
              <Checkbox id="show-archived-risks" label={`Show archived (${archivedCount})`} checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            )}
            <Button onClick={onNew}>
              <Plus className="size-4" aria-hidden /> New Risk Assessment
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardBody>
        {error && (
          <div className="mb-4">
            <Alert tone="danger">{error}</Alert>
          </div>
        )}
        <DataTable columns={columns} rows={rows} rowKey={(row) => row.id} isLoading={isLoading} emptyMessage="No risk assessments yet. Add one for each risk this client has." />
      </CardBody>

      <ConfirmDialog
        isOpen={archiving !== null}
        title="Archive risk assessment"
        message={`Archive "${archiving?.risk_name ?? ""}"? It comes off the list but is kept with its full history, and can be restored at any time.`}
        confirmLabel="Archive"
        tone="danger"
        isLoading={archive.isPending}
        error={archiveError}
        onConfirm={() => void confirmArchive()}
        onCancel={() => setArchiving(null)}
      />
      {historyOf && <VersionsDrawer assessment={historyOf} serviceUser={serviceUser} onClose={() => setHistoryOf(null)} />}
    </Card>
  );
}

function OpenRiskAssessment({
  id,
  serviceUser,
  isEditing,
  onEdit,
  onRead,
  onBack,
  onNew,
  onDirtyChange,
}: {
  id: number;
  serviceUser: ServiceUser;
  isEditing: boolean;
  onEdit: () => void;
  onRead: () => void;
  onBack: () => void;
  onNew: () => void;
  onDirtyChange: (isDirty: boolean) => void;
}) {
  const { data: all } = useRiskAssessments(serviceUser.id);
  const { data: assessment, isLoading, isFetchedAfterMount, error: loadError } = useRiskAssessment(id);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setError(null);
    setIsDownloading(true);
    try {
      await downloadRiskAssessmentPdf(id);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not create the PDF. Please try again."));
    } finally {
      setIsDownloading(false);
    }
  }

  // One of several: the way to the others, and to adding another, is always in view.
  const count = (all ?? []).filter((item) => !item.archived_at).length;
  const siblings = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-teal hover:text-teal/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
      >
        <ArrowLeft className="size-4" aria-hidden />
        All risk assessments{count > 0 ? ` (${count})` : ""}
      </button>
      <Button variant="secondary" onClick={onNew}>
        <Plus className="size-4" aria-hidden /> New Risk Assessment
      </Button>
    </div>
  );

  // Editing waits for the latest copy, so it can't start from an old one.
  if (isLoading || !assessment || (isEditing && !isFetchedAfterMount)) {
    return (
      <div className="space-y-3">
        {siblings}
        <Card>
          <CardBody>{loadError ? <Alert tone="danger">{apiErrorMessage(loadError, "Could not open this risk assessment.")}</Alert> : "Loading…"}</CardBody>
        </Card>
      </div>
    );
  }

  if (isEditing && !assessment.archived_at) {
    return <RiskAssessmentForm serviceUserId={serviceUser.id} existing={assessment} onDirtyChange={onDirtyChange} onCancel={onRead} onSaved={onRead} />;
  }

  return (
    <div className="space-y-3">
      {siblings}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="flex flex-wrap items-center gap-2 font-display text-base font-bold text-ink">
                {assessment.risk_name}
                {assessment.archived_at && <StatusBadge label="Archived" tone="neutral" />}
              </h2>
              <p className="text-xs text-inksoft">
                Version {assessment.version}, saved {formatDateTime(assessment.updated_at)}
                {assessment.updated_by_name ? ` by ${assessment.updated_by_name}` : ""}. First written {formatDate(assessment.created_at)}
                {assessment.created_by_name ? ` by ${assessment.created_by_name}` : ""}.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setIsHistoryOpen(true)}>
                Version history
              </Button>
              <Button variant="secondary" onClick={() => printRiskAssessment(asPrintable(assessment), serviceUser)}>
                Print
              </Button>
              <Button variant="secondary" onClick={() => void download()} isLoading={isDownloading}>
                Download PDF
              </Button>
              {!assessment.archived_at && <Button onClick={onEdit}>Edit</Button>}
            </div>
          </div>
        </CardHeader>
        <CardBody>
          {error && (
            <div className="mb-4">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}
          <Content assessment={assessment} />
        </CardBody>
        {isHistoryOpen && <VersionsDrawer assessment={assessment} serviceUser={serviceUser} onClose={() => setIsHistoryOpen(false)} />}
      </Card>
    </div>
  );
}

function BackButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="shrink-0 rounded-lg p-1.5 text-inksoft transition-colors duration-150 hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
    >
      <ArrowLeft className="size-5" aria-hidden />
    </button>
  );
}

function Content({ assessment }: { assessment: Pick<RiskAssessment, "risk_triggers" | "risk_management" | "report"> }) {
  const block = (title: string, children: ReactNode) => (
    <div>
      <h3 className="mb-1 text-xs font-semibold tracking-wide text-inksoft uppercase">{title}</h3>
      {children}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {block("Risk triggers", <p className="text-sm whitespace-pre-line text-ink">{assessment.risk_triggers}</p>)}
        {block("Risk management", <p className="text-sm whitespace-pre-line text-ink">{assessment.risk_management}</p>)}
      </div>
      {block(
        "Report",
        assessment.report ? (
          <div className="document-text rounded-lg border border-line px-4 py-4 sm:px-8 sm:py-6" dangerouslySetInnerHTML={{ __html: sanitizeDocument(assessment.report) }} />
        ) : (
          <p className="text-sm text-inksoft italic">No written report.</p>
        ),
      )}
    </div>
  );
}

function RiskAssessmentForm({
  serviceUserId,
  existing,
  onCancel,
  onSaved,
  onDirtyChange,
}: {
  serviceUserId: number;
  existing: RiskAssessment | null;
  onCancel: () => void;
  onSaved: (id: number) => void;
  onDirtyChange: (isDirty: boolean) => void;
}) {
  const save = useSaveRiskAssessment(serviceUserId);
  // Fixed at opening: a refetch meanwhile mustn't change which version this edit is based on.
  const [base] = useState(existing);
  const [original] = useState({
    risk_name: existing?.risk_name ?? "",
    risk_triggers: existing?.risk_triggers ?? "",
    risk_management: existing?.risk_management ?? "",
    report: existing?.report ?? "",
  });
  const [draft, setDraft] = useState(original);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);

  // A field left blank is the usual reason, so its message goes once it isn't.
  const errorFor = (field: "risk_name" | "risk_triggers" | "risk_management") => (draft[field].trim() ? undefined : errors[field]);

  const isDirty = (Object.keys(original) as (keyof typeof original)[]).some((field) => draft[field] !== original[field]);

  // The profile asks before switching tabs, and the browser before closing.
  useEffect(() => {
    onDirtyChange(isDirty);
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    const missing = {
      ...(draft.risk_name.trim() ? {} : { risk_name: "Give the risk a name." }),
      ...(draft.risk_triggers.trim() ? {} : { risk_triggers: "Say what triggers this risk." }),
      ...(draft.risk_management.trim() ? {} : { risk_management: "Say how this risk is managed." }),
    };
    setErrors(missing);
    setMessage(null);
    if (Object.keys(missing).length > 0) {
      document.getElementById("ra-name")?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    try {
      const saved = await save.mutateAsync({
        existing: base,
        input: {
          risk_name: draft.risk_name.trim(),
          risk_triggers: draft.risk_triggers.trim(),
          risk_management: draft.risk_management.trim(),
          report: draft.report || null,
        },
      });
      onSaved(saved.id);
    } catch (err) {
      setErrors(apiFieldErrors(err));
      setMessage(apiErrorMessage(err, "Could not save this risk assessment. Nothing you've written has been lost; please try again."));
    }
  }

  const leave = () => (isDirty ? setIsLeaving(true) : onCancel());

  return (
    <Card className="overflow-visible!">
      <form onSubmit={handleSave} noValidate>
        <CardHeader>
          <div className="flex items-center gap-3">
            <BackButton onClick={leave} label="Back" />
            <h2 className="font-display text-base font-bold text-ink">{existing ? `Edit: ${existing.risk_name}` : "New Risk Assessment"}</h2>
          </div>
        </CardHeader>
        <CardBody>
          <FormField label="Risk name" htmlFor="ra-name" required error={errorFor("risk_name")}>
            <Input
              id="ra-name"
              maxLength={255}
              placeholder="e.g. Falls when getting up at night"
              aria-invalid={Boolean(errorFor("risk_name"))}
              value={draft.risk_name}
              onChange={(e) => setDraft({ ...draft, risk_name: e.target.value })}
            />
          </FormField>
          <div className="grid grid-cols-1 gap-x-4 lg:grid-cols-2">
            <FormField label="Risk triggers" htmlFor="ra-triggers" required error={errorFor("risk_triggers")}>
              <Textarea
                id="ra-triggers"
                placeholder="What sets it off or makes it more likely"
                aria-invalid={Boolean(errorFor("risk_triggers"))}
                value={draft.risk_triggers}
                onChange={(e) => setDraft({ ...draft, risk_triggers: e.target.value })}
              />
            </FormField>
            <FormField label="Risk management" htmlFor="ra-management" required error={errorFor("risk_management")}>
              <Textarea
                id="ra-management"
                placeholder="What carers do to prevent it, and what to do if it happens"
                aria-invalid={Boolean(errorFor("risk_management"))}
                value={draft.risk_management}
                onChange={(e) => setDraft({ ...draft, risk_management: e.target.value })}
              />
            </FormField>
          </div>
          <div>
            <p className="mb-1 text-sm font-medium text-ink">Report</p>
            <Suspense fallback={<div className="rounded-lg border border-line bg-paper px-4 py-16 text-center text-sm text-inksoft">Opening the editor…</div>}>
              <DocumentEditor
                id="ra-report"
                aria-label="Risk assessment report"
                placeholder="Write the full risk assessment here…"
                initialValue={original.report}
                onChange={(report) => setDraft((current) => ({ ...current, report }))}
              />
            </Suspense>
            {errors.report && <p className="mt-1 text-sm text-red-600">{errors.report}</p>}
          </div>
        </CardBody>
        {/* Always in reach: the report can run to several screens. */}
        <div className="sticky bottom-0 z-[5] rounded-b-lg border-t border-line bg-white px-4 py-3">
          {message && (
            <div className="mb-3" role="alert">
              <Alert tone="danger">{message}</Alert>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="mr-auto text-xs text-inksoft">
              {isDirty ? "Not saved yet" : existing ? "Saving keeps the current version in the history." : ""}
            </span>
            <Button type="button" variant="secondary" onClick={leave}>
              Cancel
            </Button>
            <Button type="submit" isLoading={save.isPending} disabled={!isDirty}>
              Save
            </Button>
          </div>
        </div>
      </form>

      <ConfirmDialog
        isOpen={isLeaving}
        title="Leave without saving?"
        message="What you've written since you last saved will be lost."
        confirmLabel="Leave without saving"
        tone="danger"
        onConfirm={onCancel}
        onCancel={() => setIsLeaving(false)}
      />
    </Card>
  );
}

function VersionsDrawer({ assessment, serviceUser, onClose }: { assessment: RiskAssessment; serviceUser: ServiceUser; onClose: () => void }) {
  const { data: versions, isLoading } = useRiskAssessmentVersions(assessment.id);
  const [openVersion, setOpenVersion] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <Drawer isOpen onClose={onClose} title={`Version history: ${assessment.risk_name}`} size="wide">
      {error && (
        <div className="mb-3">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      {isLoading && <p className="text-sm text-inksoft">Loading…</p>}
      <ol className="space-y-2">
        {(versions ?? []).map((version) => {
          const isOpen = openVersion === version.version;
          return (
            <li key={version.id} className="rounded-lg border border-line">
              <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0 text-sm">
                  <p className="flex items-center gap-2 font-semibold text-ink">
                    Version {version.version}
                    {version.version === assessment.version && <StatusBadge label="Current" tone="success" />}
                  </p>
                  <p className="text-inksoft">
                    Saved {formatDateTime(version.saved_at)}
                    {version.saved_by_name ? ` by ${version.saved_by_name}` : ""}
                  </p>
                  <p className="mt-1 text-ink">{version.changes.length > 0 ? `Changed the ${version.changes.join(", ")}` : "First version"}</p>
                </div>
                <div className="flex gap-3 text-sm font-medium">
                  <button type="button" aria-expanded={isOpen} className="text-teal hover:text-teal/80" onClick={() => setOpenVersion(isOpen ? null : version.version)}>
                    {isOpen ? "Hide" : "View"}
                  </button>
                  <button type="button" className="text-teal hover:text-teal/80" onClick={() => printRiskAssessment(version, serviceUser)}>
                    Print
                  </button>
                  <button
                    type="button"
                    className="text-teal hover:text-teal/80"
                    onClick={() => {
                      setError(null);
                      downloadRiskAssessmentPdf(assessment.id, version.version).catch((err) => setError(apiErrorMessage(err, "Could not create the PDF. Please try again.")));
                    }}
                  >
                    PDF
                  </button>
                </div>
              </div>
              {isOpen && (
                <div className="border-t border-line px-4 py-4">
                  <p className="mb-4 font-semibold text-ink">{version.risk_name}</p>
                  <Content assessment={version} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Drawer>
  );
}
