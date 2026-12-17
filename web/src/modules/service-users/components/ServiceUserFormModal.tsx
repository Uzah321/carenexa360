import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Alert, Button, FileUpload, FormField, Input, Modal, Select, Textarea } from "../../../design-system";
import { apiErrorMessage, apiFieldErrors } from "../../../lib/api-error";
import type { ServiceUser } from "../../../lib/types";
import { addressFrom, addressInput, EMPTY_ADDRESS, type AddressValue } from "../../addresses/address";
import { AddressFields } from "../../addresses/components/AddressFields";
import { uploadServiceUserDocument } from "../../documents/api";
import { LocationSelect } from "../../organization/components/LocationSelect";
import { useCreateServiceUser, useUpdateServiceUser } from "../api";
import { carePathwayErrors, carePathwayFrom, carePathwaySummary } from "../carePathway";
import { personalDetailsFrom, personalDetailsInput } from "../personalDetails";
import { CarePathwayFields } from "./CarePathwayFields";
import { DnacprFields, dnacprErrors, type DnacprValue } from "./DnacprFields";
import { PersonalDetailsFields } from "./PersonalDetailsFields";

const HOSPITAL_RECORD_CATEGORY = "Hospital Record";
const FORM_ID = "service-user-form";

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="mt-6 border-t border-line pt-5 first:mt-0 first:border-0 first:pt-0">
      <h3 className="font-display text-sm font-semibold text-ink">{title}</h3>
      {description && <p className="mt-0.5 text-xs text-inksoft">{description}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/**
 * Add a client, or edit one. Both need a complete Care Pathway to save.
 *
 * The DNACPR status is asked for when adding. Afterwards it's changed in
 * Medical History, with its form, so a client's other details can always be
 * corrected without touching a clinical decision.
 *
 * Mounted only while open, so it always starts from the saved record.
 */
export function ServiceUserFormModal({ serviceUser, onClose }: { serviceUser?: ServiceUser; onClose: () => void }) {
  const isNew = !serviceUser;
  const create = useCreateServiceUser();
  const update = useUpdateServiceUser(serviceUser?.id ?? 0);

  const [details, setDetails] = useState(() => personalDetailsFrom(serviceUser));
  const [branchId, setBranchId] = useState<number | null | undefined>(serviceUser?.branch_id ?? null);
  const [savedAddress] = useState<AddressValue>(() => (serviceUser ? addressFrom(serviceUser) : EMPTY_ADDRESS));
  const [address, setAddress] = useState(savedAddress);
  const [pathway, setPathway] = useState(() => carePathwayFrom(serviceUser));
  const [dnacpr, setDnacpr] = useState<DnacprValue>({ resuscitation_status: "", resuscitation_notes: "", dnacpr_document: null });
  const [status, setStatus] = useState<string>(serviceUser?.status ?? "active");
  const [hospital, setHospital] = useState({
    referring_hospital: serviceUser?.referring_hospital ?? "",
    hospital_record_number: serviceUser?.hospital_record_number ?? "",
    discharge_date: serviceUser?.discharge_date ?? "",
    discharge_summary: serviceUser?.discharge_summary ?? "",
  });
  const [hospitalFile, setHospitalFile] = useState<File | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [isAttaching, setIsAttaching] = useState(false);
  // Saved, but its attachment didn't go up: there's nothing left to submit.
  const [isSaved, setIsSaved] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  function fail(fieldErrors: Record<string, string>, text: string) {
    setErrors(fieldErrors);
    setMessage(text);
    // The first thing to put right, or the message when it isn't about one field.
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLElement>(`#${FORM_ID} [aria-invalid="true"]`);
      (field ?? topRef.current)?.scrollIntoView({ block: "center", behavior: "smooth" });
      field?.focus({ preventScroll: true });
    });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    const missing = { ...(isNew ? dnacprErrors(dnacpr) : {}), ...carePathwayErrors(pathway) };
    if (Object.keys(missing).length > 0) {
      const others = [missing.resuscitation_status, missing.dnacpr_document].filter(Boolean);
      fail(missing, [...others, carePathwaySummary(missing)].filter(Boolean).join(" "));
      return;
    }
    setErrors({});
    setMessage(null);

    const input = {
      ...personalDetailsInput(details),
      branch_id: branchId,
      ...addressInput(address, savedAddress),
      ...pathway,
      referring_hospital: hospital.referring_hospital.trim() || null,
      hospital_record_number: hospital.hospital_record_number.trim() || null,
      discharge_date: hospital.discharge_date || null,
      discharge_summary: hospital.discharge_summary.trim() || null,
    };

    let saved: ServiceUser;
    try {
      saved = isNew
        ? await create.mutateAsync({
            ...input,
            resuscitation_status: dnacpr.resuscitation_status || null,
            resuscitation_notes: dnacpr.resuscitation_notes.trim() || null,
            dnacpr_document: dnacpr.dnacpr_document,
          })
        : await update.mutateAsync({ ...input, status });
    } catch (err) {
      fail(apiFieldErrors(err), apiErrorMessage(err, `Could not ${isNew ? "add this service user" : "save these changes"}. Please try again.`));
      return;
    }

    // The client is saved by now, so a failure from here on is only the
    // attachment and mustn't read as if nothing was saved.
    if (hospitalFile) {
      setIsAttaching(true);
      try {
        await uploadServiceUserDocument(saved.id, { file: hospitalFile, category: HOSPITAL_RECORD_CATEGORY });
      } catch (err) {
        setIsSaved(true);
        fail({}, `${saved.first_name} ${saved.last_name} was added, but the hospital file didn't upload (${apiErrorMessage(err, "unknown problem")}). Add it from their Medical History tab instead.`);
        return;
      } finally {
        setIsAttaching(false);
      }
    }
    onClose();
  }

  return (
    <Modal
      isOpen
      size="wide"
      onClose={onClose}
      title={isNew ? "New Service User" : `Edit ${serviceUser.first_name} ${serviceUser.last_name}`}
      footer={
        isSaved ? (
          <Button onClick={onClose}>Close</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button form={FORM_ID} type="submit" isLoading={create.isPending || update.isPending || isAttaching}>
              {isNew ? "Add service user" : "Save"}
            </Button>
          </>
        )
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit}>
        <div ref={topRef}>
          {message && (
            <div className="mb-4" role="alert">
              <Alert tone="danger">{message}</Alert>
            </div>
          )}
        </div>

        <Section title="Personal details">
          <PersonalDetailsFields idPrefix="su" value={details} onChange={setDetails} errors={errors} />
          <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
            <FormField label="Location" htmlFor="su-branch" error={errors.branch_id}>
              <LocationSelect id="su-branch" value={branchId} onChange={setBranchId} />
            </FormField>
            {!isNew && (
              <FormField label="Status" htmlFor="su-status" error={errors.status}>
                <Select id="su-status" value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="discharged">Discharged</option>
                </Select>
              </FormField>
            )}
          </div>
        </Section>

        <Section title="Home address">
          <AddressFields idPrefix="su-address" value={address} onChange={setAddress} errors={errors} />
        </Section>

        {isNew && (
          <Section title="DNACPR" description="Do Not Attempt Cardiopulmonary Resuscitation. Most people don't have a decision in place; record what you know.">
            <DnacprFields idPrefix="su" value={dnacpr} onChange={setDnacpr} errors={errors} />
          </Section>
        )}

        <Section title="Care Pathway" description="Care and support needs. Every part has to be completed before this record can be saved.">
          <CarePathwayFields idPrefix="su-pathway" value={pathway} onChange={setPathway} errors={errors} />
        </Section>

        <Section title="Hospital records" description="If they're coming from hospital, so care can pick up from the right starting point.">
          <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-3">
            <FormField label="Referring hospital" htmlFor="su-hospital" error={errors.referring_hospital}>
              <Input
                id="su-hospital"
                value={hospital.referring_hospital}
                onChange={(e) => setHospital({ ...hospital, referring_hospital: e.target.value })}
              />
            </FormField>
            <FormField label="Hospital record number" htmlFor="su-hospital-number" error={errors.hospital_record_number}>
              <Input
                id="su-hospital-number"
                value={hospital.hospital_record_number}
                onChange={(e) => setHospital({ ...hospital, hospital_record_number: e.target.value })}
              />
            </FormField>
            <FormField label="Discharge date" htmlFor="su-discharged" error={errors.discharge_date}>
              <Input
                id="su-discharged"
                type="date"
                value={hospital.discharge_date}
                onChange={(e) => setHospital({ ...hospital, discharge_date: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Discharge summary" htmlFor="su-discharge-summary" error={errors.discharge_summary}>
            <Textarea
              id="su-discharge-summary"
              rows={3}
              placeholder="Diagnosis, treatment, and condition at discharge: what the care team should know before the first visit."
              value={hospital.discharge_summary}
              onChange={(e) => setHospital({ ...hospital, discharge_summary: e.target.value })}
            />
          </FormField>
          {isNew && (
            <FormField label="Discharge letter or scan" htmlFor="su-hospital-file" hint="PDF or image of the hospital discharge paperwork.">
              <FileUpload accept="application/pdf,image/*" onSelect={setHospitalFile} />
            </FormField>
          )}
        </Section>
      </form>
    </Modal>
  );
}
