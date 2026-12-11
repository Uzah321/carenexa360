import { useState, type FormEvent } from "react";
import { Alert, Button, FileUpload, FormField, Input, Textarea } from "../../../design-system";
import { apiErrorMessage } from "../../../lib/api-error";
import { formatDate } from "../../../lib/preferences";
import type { ServiceUser } from "../../../lib/types";
import { downloadDocument, useServiceUserDocuments, useUploadDocument } from "../../documents/api";
import { useUpdateServiceUser } from "../api";
import { EditableCard, InfoRow, TextBlock } from "./ProfileCards";

const HOSPITAL_RECORD_CATEGORY = "Hospital Record";

function HospitalDocuments({ serviceUserId }: { serviceUserId: number }) {
  const { data: documents, isLoading } = useServiceUserDocuments(serviceUserId);
  const upload = useUploadDocument(serviceUserId);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hospitalDocuments = (documents ?? []).filter((doc) => doc.category === HOSPITAL_RECORD_CATEGORY);

  async function handleUpload() {
    if (!pendingFile) return;
    setError(null);
    try {
      await upload.mutateAsync({ file: pendingFile, category: HOSPITAL_RECORD_CATEGORY });
      setPendingFile(null);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not upload this file. Please try again."));
    }
  }

  return (
    <div className="border-t border-line pt-3">
      <div className="mb-1 text-sm text-inksoft">Discharge letters &amp; scans</div>
      {error && (
        <div className="mb-2">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      {!isLoading && hospitalDocuments.length > 0 && (
        <ul className="mb-3 space-y-1">
          {hospitalDocuments.map((doc) => (
            <li key={doc.id} className="flex items-center justify-between text-sm">
              <span className="truncate text-ink">{doc.original_filename}</span>
              <button
                type="button"
                className="ml-2 shrink-0 font-medium text-teal hover:text-teal/90"
                onClick={() => downloadDocument(doc.id, doc.original_filename)}
              >
                Download
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1">
          <FileUpload accept="application/pdf,image/*" onSelect={setPendingFile} />
        </div>
        <Button variant="secondary" onClick={handleUpload} disabled={!pendingFile} isLoading={upload.isPending}>
          Upload
        </Button>
      </div>
    </div>
  );
}

/** Referral, hospital number and discharge details, with the letters that came with them. */
export function HospitalRecordsCard({ serviceUser }: { serviceUser: ServiceUser }) {
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const updateServiceUser = useUpdateServiceUser(serviceUser.id);
  const fromRecord = () => ({
    referring_hospital: serviceUser.referring_hospital ?? "",
    hospital_record_number: serviceUser.hospital_record_number ?? "",
    discharge_date: serviceUser.discharge_date ?? "",
    discharge_summary: serviceUser.discharge_summary ?? "",
  });
  const [draft, setDraft] = useState(fromRecord);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await updateServiceUser.mutateAsync({
        referring_hospital: draft.referring_hospital || null,
        hospital_record_number: draft.hospital_record_number || null,
        discharge_date: draft.discharge_date || null,
        discharge_summary: draft.discharge_summary || null,
      });
      setIsOpen(false);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save the hospital records. Please try again."));
    }
  }

  return (
    <EditableCard
      title="Hospital Records"
      formId="edit-hospital-records-form"
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (open) {
          setDraft(fromRecord());
          setError(null);
        }
        setIsOpen(open);
      }}
      isSaving={updateServiceUser.isPending}
      error={error}
      onSubmit={handleSave}
      form={
        <>
          <FormField label="Referring hospital" htmlFor="hr-referring">
            <Input
              id="hr-referring"
              value={draft.referring_hospital}
              onChange={(e) => setDraft({ ...draft, referring_hospital: e.target.value })}
            />
          </FormField>
          <FormField label="Hospital record number" htmlFor="hr-record-number">
            <Input
              id="hr-record-number"
              value={draft.hospital_record_number}
              onChange={(e) => setDraft({ ...draft, hospital_record_number: e.target.value })}
            />
          </FormField>
          <FormField label="Discharge date" htmlFor="hr-discharge-date">
            <Input
              id="hr-discharge-date"
              type="date"
              value={draft.discharge_date}
              onChange={(e) => setDraft({ ...draft, discharge_date: e.target.value })}
            />
          </FormField>
          <FormField label="Discharge summary" htmlFor="hr-discharge-summary">
            <Textarea
              id="hr-discharge-summary"
              value={draft.discharge_summary}
              onChange={(e) => setDraft({ ...draft, discharge_summary: e.target.value })}
            />
          </FormField>
        </>
      }
    >
      <dl>
        <InfoRow label="Referring hospital" value={serviceUser.referring_hospital} />
        <InfoRow label="Hospital record number" value={serviceUser.hospital_record_number} />
        <InfoRow label="Discharge date" value={serviceUser.discharge_date ? formatDate(serviceUser.discharge_date) : null} />
        <TextBlock label="Discharge summary" value={serviceUser.discharge_summary} empty="None recorded" />
      </dl>
      <HospitalDocuments serviceUserId={serviceUser.id} />
    </EditableCard>
  );
}
