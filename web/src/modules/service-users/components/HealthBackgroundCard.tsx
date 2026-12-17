import { FileText } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Alert, Button, Card, CardBody, CardHeader, FormField, Modal, Select, SelectWithOther, StatusBadge } from "../../../design-system";
import { apiErrorMessage, apiFieldErrors } from "../../../lib/api-error";
import { formatDate, formatDateTime } from "../../../lib/preferences";
import { SMOKING_STATUSES, type CareDocument, type ResuscitationStatus, type ServiceUser, type ServiceUserContact, type SmokingStatus } from "../../../lib/types";
import { canViewDocument, documentViewUrl, downloadDocument, useServiceUserDocuments } from "../../documents/api";
import { RESUSCITATION_LABELS, SMOKING_LABELS } from "../../medical-history/categories";
import { useUpdateServiceUser } from "../api";
import { DNACPR_CATEGORY } from "../dnacpr";
import { ALCOHOL_OPTIONS } from "../options";
import { DnacprFields, dnacprErrors, type DnacprValue } from "./DnacprFields";
import { InfoRow } from "./ProfileCards";

const RESUSCITATION_TONE: Record<ResuscitationStatus, "danger" | "success" | "warning"> = {
  dnacpr: "danger",
  for_resuscitation: "success",
  not_confirmed: "warning",
};

/** The DNACPR decision with its form, the GP, smoking and alcohol. */
export function HealthBackgroundCard({ serviceUser, gps }: { serviceUser: ServiceUser; gps: ServiceUserContact[] }) {
  const [isEditing, setIsEditing] = useState(false);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <span>Health Background</span>
          <Button variant="secondary" onClick={() => setIsEditing(true)}>
            Edit
          </Button>
        </div>
      </CardHeader>
      <CardBody>
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 lg:grid-cols-2">
          <DnacprSection serviceUser={serviceUser} onEdit={() => setIsEditing(true)} />
          <dl>
            <InfoRow
              label="Registered GP"
              value={
                gps.length > 0 ? (
                  gps.map((gp) => (
                    <div key={gp.id}>
                      {gp.name}
                      {gp.phone && <span className="font-normal text-inksoft"> · {gp.phone}</span>}
                    </div>
                  ))
                ) : (
                  <span className="font-normal text-inksoft">Add a GP on the Contacts tab</span>
                )
              }
            />
            <InfoRow label="Smoking" value={serviceUser.smoking_status ? SMOKING_LABELS[serviceUser.smoking_status] : null} />
            <InfoRow label="Alcohol" value={serviceUser.alcohol_intake} />
          </dl>
        </div>
      </CardBody>

      {isEditing && <HealthBackgroundModal serviceUser={serviceUser} onClose={() => setIsEditing(false)} />}
    </Card>
  );
}

/**
 * The decision and its paperwork, each with its own who and when. They're
 * shown apart because either can be on record without the other being right:
 * most of all a decision whose form nobody has uploaded.
 */
function DnacprSection({ serviceUser, onEdit }: { serviceUser: ServiceUser; onEdit: () => void }) {
  const { data: documents } = useServiceUserDocuments(serviceUser.id);
  const status = serviceUser.resuscitation_status;
  const form = serviceUser.dnacpr_document ?? null;
  const earlierForms = (documents ?? []).filter((doc) => doc.category === DNACPR_CATEGORY && doc.id !== form?.id);

  const recorded = [
    serviceUser.resuscitation_recorded_at ? `Recorded ${formatDateTime(serviceUser.resuscitation_recorded_at)}` : null,
    serviceUser.resuscitation_recorded_by_name ? `by ${serviceUser.resuscitation_recorded_by_name}` : null,
  ].filter(Boolean);

  return (
    <section aria-label="DNACPR" className="space-y-3 text-sm">
      <Labelled label="DNACPR decision">
        {status ? <StatusBadge label={RESUSCITATION_LABELS[status]} tone={RESUSCITATION_TONE[status]} /> : <StatusBadge label="Not recorded" tone="warning" />}
        {recorded.length > 0 && <p className="mt-1 text-xs text-inksoft">{recorded.join(" ")}</p>}
        {serviceUser.resuscitation_notes && <p className="mt-1.5 whitespace-pre-line text-ink">{serviceUser.resuscitation_notes}</p>}
        {!status && (
          <p className="mt-1 text-xs text-inksoft">
            A status is needed for every client.{" "}
            <button type="button" className="font-medium text-teal hover:text-teal/80" onClick={onEdit}>
              Record it now
            </button>
          </p>
        )}
      </Labelled>

      {status === "dnacpr" && (
        <Labelled label="DNACPR form">
          {form ? (
            <FormOnRecord document={form} />
          ) : (
            <Alert tone="danger">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>The decision is recorded, but its form hasn't been uploaded.</span>
                <Button variant="secondary" className="px-3 py-1.5" onClick={onEdit}>
                  Upload the form
                </Button>
              </div>
            </Alert>
          )}
        </Labelled>
      )}

      {earlierForms.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs font-medium text-inksoft hover:text-ink">
            {earlierForms.length} earlier DNACPR form{earlierForms.length === 1 ? "" : "s"}, not supporting a current decision
          </summary>
          <div className="mt-2 space-y-2">
            {earlierForms.map((document) => (
              <FormOnRecord key={document.id} document={document} />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-inksoft">{label}</p>
      {children}
    </div>
  );
}

function FormOnRecord({ document }: { document: CareDocument }) {
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line px-3 py-2">
      <FileText className="size-5 shrink-0 text-teal" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-ink">{document.original_filename}</p>
        <p className="text-xs text-inksoft">
          Uploaded {formatDate(document.created_at)}
          {document.uploaded_by_name ? ` by ${document.uploaded_by_name}` : ""}
        </p>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
      <div className="flex shrink-0 gap-3 font-medium">
        {canViewDocument(document) && (
          <a href={documentViewUrl(document.id)} target="_blank" rel="noopener" className="text-teal hover:text-teal/80">
            View
          </a>
        )}
        <button
          type="button"
          className="text-teal hover:text-teal/80"
          onClick={() => {
            setError(null);
            downloadDocument(document.id, document.original_filename).catch(() => setError("Could not download this file. Please try again."));
          }}
        >
          Download
        </button>
      </div>
    </div>
  );
}

function HealthBackgroundModal({ serviceUser, onClose }: { serviceUser: ServiceUser; onClose: () => void }) {
  const update = useUpdateServiceUser(serviceUser.id);
  const [dnacpr, setDnacpr] = useState<DnacprValue>({
    resuscitation_status: serviceUser.resuscitation_status ?? "",
    resuscitation_notes: serviceUser.resuscitation_notes ?? "",
    dnacpr_document: null,
  });
  const [smoking, setSmoking] = useState<SmokingStatus | "">(serviceUser.smoking_status ?? "");
  const [alcohol, setAlcohol] = useState(serviceUser.alcohol_intake ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);

  const currentForm = serviceUser.resuscitation_status === "dnacpr" ? serviceUser.dnacpr_document : null;

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    const missing = dnacprErrors(dnacpr, Boolean(currentForm));
    setErrors(missing);
    setMessage(null);
    if (Object.keys(missing).length > 0) return;

    try {
      await update.mutateAsync({
        resuscitation_status: dnacpr.resuscitation_status || null,
        resuscitation_notes: dnacpr.resuscitation_notes.trim() || null,
        dnacpr_document: dnacpr.dnacpr_document,
        smoking_status: smoking || null,
        alcohol_intake: alcohol.trim() || null,
      });
      onClose();
    } catch (err) {
      setErrors(apiFieldErrors(err));
      setMessage(apiErrorMessage(err, "Could not save the health background. Please try again."));
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Edit Health Background"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button form="edit-health-background-form" type="submit" isLoading={update.isPending}>
            Save
          </Button>
        </>
      }
    >
      <form id="edit-health-background-form" onSubmit={handleSave}>
        {message && (
          <div className="mb-4">
            <Alert tone="danger">{message}</Alert>
          </div>
        )}
        <DnacprFields idPrefix="hb" value={dnacpr} onChange={setDnacpr} errors={errors} currentFormName={currentForm?.original_filename} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField label="Smoking" htmlFor="hb-smoking">
            <Select id="hb-smoking" value={smoking} onChange={(e) => setSmoking(e.target.value as SmokingStatus | "")}>
              <option value="">Not recorded</option>
              {SMOKING_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {SMOKING_LABELS[s]}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Alcohol" htmlFor="hb-alcohol">
            <SelectWithOther id="hb-alcohol" options={ALCOHOL_OPTIONS} placeholder="Not recorded" value={alcohol} onChange={setAlcohol} />
          </FormField>
        </div>
      </form>
    </Modal>
  );
}
