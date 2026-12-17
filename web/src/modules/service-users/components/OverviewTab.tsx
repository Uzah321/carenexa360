import { useState, type FormEvent } from "react";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  FormField,
  Input,
  Select,
  StatusBadge,
  TagInput,
  Textarea,
} from "../../../design-system";
import { apiErrorMessage, apiFieldErrors } from "../../../lib/api-error";
import { formatDate } from "../../../lib/preferences";
import type { ServiceUser } from "../../../lib/types";
import { addressFrom, addressInput } from "../../addresses/address";
import { AddressFields } from "../../addresses/components/AddressFields";
import { useMedications } from "../../medications/api";
import { useStaff } from "../../staff/api";
import { useServiceUserContacts, useUpdateServiceUser, type ServiceUserInput } from "../api";
import {
  ageFrom,
  carersPerVisitText,
  conditionsOf,
  contactNumbers,
  contactsOfType,
  DNAR_LABEL,
  dnarState,
  fullName,
  IMMEDIATE_RISK_SUGGESTIONS,
  REFER_TO_EMAR,
} from "../essentialInfo";
import { CARE_PATHWAY_FIELDS, carePathwayErrors, carePathwayFrom, carePathwaySummary, isCarePathwayComplete } from "../carePathway";
import { personalDetailsFrom, personalDetailsInput } from "../personalDetails";
import { CarePathwayFields } from "./CarePathwayFields";
import { PersonalDetailsFields } from "./PersonalDetailsFields";
import { EditableCard, InfoRow, TextBlock } from "./ProfileCards";
import { LocationZoneCard } from "./LocationZoneCard";

export type ProfileTabKey = "medical-history" | "medications" | "contacts" | "consent";

/**
 * The client's "My Essential Information", laid out as the printed profile
 * is: personal details and medical summary, then care needs and medication
 * support, then visits and care notes. Everything but Care Notes, Care Team
 * and Location goes on the printable profile.
 */
export function OverviewTab({ serviceUser, onOpenTab }: { serviceUser: ServiceUser; onOpenTab: (tab: ProfileTabKey) => void }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <PersonalInformationCard serviceUser={serviceUser} />
      <MedicalSummaryCard serviceUser={serviceUser} onOpenTab={onOpenTab} />
      <CarePathwayCard serviceUser={serviceUser} />
      <MyMedicationCard serviceUser={serviceUser} onOpenTab={onOpenTab} />
      <AboutMyVisitsCard serviceUser={serviceUser} />
      <CareNotesCard serviceUser={serviceUser} />
      <CareTeamCard serviceUser={serviceUser} />
      <LocationZoneCard serviceUser={serviceUser} />
    </div>
  );
}

/**
 * Opens a section's form with a fresh copy of what's saved, and saves it
 * back. `check` returns a message per field that isn't ready to save.
 */
function useSectionForm<T extends Record<string, unknown>>(
  serviceUser: ServiceUser,
  fromRecord: () => T,
  toInput: (draft: T) => Partial<ServiceUserInput>,
  failure: string,
  check?: (draft: T) => Record<string, string>,
) {
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<T>(fromRecord);
  const update = useUpdateServiceUser(serviceUser.id);

  function onOpenChange(open: boolean) {
    if (open) {
      setDraft(fromRecord());
      setError(null);
      setFieldErrors({});
    }
    setIsOpen(open);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const problems = check?.(draft) ?? {};
    setFieldErrors(problems);
    setError(carePathwaySummary(problems));
    if (Object.keys(problems).length > 0) return;
    try {
      await update.mutateAsync(toInput(draft));
      setIsOpen(false);
    } catch (err) {
      setFieldErrors(apiFieldErrors(err));
      setError(apiErrorMessage(err, failure));
    }
  }

  return { isOpen, onOpenChange, error, fieldErrors, draft, setDraft, onSubmit, isSaving: update.isPending };
}

const nullIfBlank = (value: string) => (value.trim() === "" ? null : value);

/** Saving someone's details needs a complete Care Pathway, so it's asked for here when it isn't. */
function PersonalInformationCard({ serviceUser }: { serviceUser: ServiceUser }) {
  const savedAddress = addressFrom(serviceUser);
  const needsPathway = !isCarePathwayComplete(serviceUser);
  const section = useSectionForm(
    serviceUser,
    () => ({ details: personalDetailsFrom(serviceUser), address: savedAddress, pathway: carePathwayFrom(serviceUser) }),
    (d) => ({ ...personalDetailsInput(d.details), ...addressInput(d.address, savedAddress), ...(needsPathway ? d.pathway : {}) }),
    "Could not save these details. Please try again.",
    (d) => (needsPathway ? carePathwayErrors(d.pathway) : {}),
  );
  const { draft, setDraft } = section;
  const age = ageFrom(serviceUser.date_of_birth);

  return (
    <EditableCard
      title="Personal Information"
      formId="edit-personal-information-form"
      isOpen={section.isOpen}
      onOpenChange={section.onOpenChange}
      isSaving={section.isSaving}
      error={section.error}
      onSubmit={section.onSubmit}
      size="wide"
      form={
        <>
          <PersonalDetailsFields idPrefix="pi" value={draft.details} onChange={(details) => setDraft({ ...draft, details })} errors={section.fieldErrors} />
          <h3 className="mt-2 mb-3 border-t border-line pt-4 font-display text-sm font-semibold text-ink">Home address</h3>
          <AddressFields idPrefix="pi-address" value={draft.address} onChange={(address) => setDraft({ ...draft, address })} errors={section.fieldErrors} />
          {needsPathway && (
            <>
              <h3 className="mt-2 border-t border-line pt-4 font-display text-sm font-semibold text-ink">Care Pathway</h3>
              <p className="mt-0.5 mb-3 text-xs text-inksoft">This client's Care Pathway isn't complete. It has to be before their record can be saved.</p>
              <CarePathwayFields idPrefix="pi-pathway" value={draft.pathway} onChange={(pathway) => setDraft({ ...draft, pathway })} errors={section.fieldErrors} />
            </>
          )}
        </>
      }
    >
      <dl>
        <InfoRow label="Full name" value={fullName(serviceUser)} />
        <InfoRow label="Preferred name" value={serviceUser.preferred_name} />
        <InfoRow
          label="Date of birth"
          value={serviceUser.date_of_birth ? `${formatDate(serviceUser.date_of_birth)}${age !== null ? ` (${age})` : ""}` : null}
        />
        <InfoRow label="Gender" value={serviceUser.gender} />
        <InfoRow label="Pronouns" value={serviceUser.pronouns} />
        <InfoRow label="NHS number" value={serviceUser.nhs_number} />
        <InfoRow label="Ethnicity" value={serviceUser.ethnicity} />
        <InfoRow label="Language" value={serviceUser.language} />
        <InfoRow label="Interpreter requirements" value={serviceUser.interpreter_needs} />
        <InfoRow label="Religion" value={serviceUser.religious_background} />
        <InfoRow label="Phone" value={serviceUser.phone} />
        <InfoRow label="Email" value={serviceUser.email} />
        <TextBlock label="Address" value={serviceUser.address} />
        <TextBlock label="Living arrangements" value={serviceUser.living_arrangements} />
        <InfoRow label="Funding source" value={serviceUser.funding_source} />
      </dl>
    </EditableCard>
  );
}

/**
 * Read-only here: conditions, allergies and DNAR are recorded in Medical
 * History, and the GP in Contacts, so each is only ever entered once.
 */
function MedicalSummaryCard({ serviceUser, onOpenTab }: { serviceUser: ServiceUser; onOpenTab: (tab: ProfileTabKey) => void }) {
  const { data: contacts } = useServiceUserContacts(serviceUser.id);
  const gps = contactsOfType(contacts ?? [], "gp");
  const conditions = conditionsOf(serviceUser);
  const dnar = dnarState(serviceUser);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <span>Medical Summary</span>
          <Button variant="secondary" className="px-3 py-1.5" onClick={() => onOpenTab("medical-history")}>
            Medical History
          </Button>
        </div>
      </CardHeader>
      <CardBody>
        <dl>
          <div className="border-b border-line py-2.5">
            <dt className="mb-1 text-sm text-inksoft">Medical conditions</dt>
            <dd>
              {conditions.length === 0 ? (
                <span className="text-sm text-inksoft italic">None recorded</span>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {conditions.map((name) => (
                    <span key={name} className="rounded-lg bg-white px-2.5 py-0.5 text-xs font-medium text-ink ring-1 ring-line ring-inset">
                      {name}
                    </span>
                  ))}
                </div>
              )}
            </dd>
          </div>
          <div className="border-b border-line py-2.5">
            <dt className="mb-1 text-sm text-inksoft">Allergies</dt>
            <dd>
              {serviceUser.allergies.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {serviceUser.allergies.map((name) => (
                    <StatusBadge key={name} label={name} tone="danger" />
                  ))}
                </div>
              ) : serviceUser.no_known_allergies ? (
                <StatusBadge label="No known allergies" tone="success" />
              ) : (
                <StatusBadge label="Not recorded" tone="warning" />
              )}
            </dd>
          </div>
          <div className="border-b border-line py-2.5">
            <dt className="mb-1 text-sm text-inksoft">DNAR</dt>
            <dd>
              <StatusBadge
                label={DNAR_LABEL[dnar]}
                tone={dnar === "in_place" ? "danger" : dnar === "not_in_place" ? "neutral" : "warning"}
              />
              {serviceUser.resuscitation_notes && (
                <p className="mt-1.5 text-sm whitespace-pre-line text-ink">{serviceUser.resuscitation_notes}</p>
              )}
            </dd>
          </div>
          <div className="py-2.5">
            <dt className="mb-1 flex items-center justify-between text-sm text-inksoft">
              <span>GP</span>
              <button type="button" className="text-xs font-medium text-teal hover:text-teal/80" onClick={() => onOpenTab("contacts")}>
                {gps.length > 0 ? "Edit in Contacts" : "Add in Contacts"}
              </button>
            </dt>
            <dd className="space-y-1.5">
              {gps.length === 0 ? (
                <span className="text-sm text-inksoft italic">No GP recorded</span>
              ) : (
                gps.map((gp) => (
                  <div key={gp.id} className="text-sm text-ink">
                    <span className="font-medium">{[gp.name, gp.organisation].filter(Boolean).join(", ")}</span>
                    {contactNumbers(gp) && <span className="text-inksoft"> · {contactNumbers(gp)}</span>}
                    {gp.address && <div className="text-xs text-inksoft">{gp.address}</div>}
                  </div>
                ))
              )}
            </dd>
          </div>
        </dl>
      </CardBody>
    </Card>
  );
}

function CarePathwayCard({ serviceUser }: { serviceUser: ServiceUser }) {
  const section = useSectionForm(
    serviceUser,
    () => carePathwayFrom(serviceUser),
    (d) => d,
    "Could not save the care pathway. Please try again.",
    carePathwayErrors,
  );

  return (
    <EditableCard
      title="Care Pathway"
      subtitle="Care and support needs. Every part is required."
      formId="edit-care-pathway-form"
      isOpen={section.isOpen}
      onOpenChange={section.onOpenChange}
      isSaving={section.isSaving}
      error={section.error}
      onSubmit={section.onSubmit}
      headerExtra={!isCarePathwayComplete(serviceUser) && <StatusBadge label="Incomplete" tone="warning" />}
      form={<CarePathwayFields idPrefix="cp" value={section.draft} onChange={section.setDraft} errors={section.fieldErrors} />}
    >
      <dl>
        {CARE_PATHWAY_FIELDS.map(({ field, label }) => (
          <TextBlock key={field} label={label} value={serviceUser[field]} />
        ))}
      </dl>
    </EditableCard>
  );
}

function MyMedicationCard({ serviceUser, onOpenTab }: { serviceUser: ServiceUser; onOpenTab: (tab: ProfileTabKey) => void }) {
  const { data: medications } = useMedications(serviceUser.id);
  const { data: contacts } = useServiceUserContacts(serviceUser.id);
  const pharmacies = contactsOfType(contacts ?? [], "pharmacy");
  const activeCount = (medications ?? []).filter((m) => m.status === "active" && !m.archived_at).length;

  const section = useSectionForm(
    serviceUser,
    () => ({
      medication_storage: serviceUser.medication_storage ?? "",
      medication_how_taken: serviceUser.medication_how_taken ?? "",
      medication_support: serviceUser.medication_support ?? "",
      medication_frequency: serviceUser.medication_frequency ?? "",
    }),
    (d) => ({
      medication_storage: nullIfBlank(d.medication_storage),
      medication_how_taken: nullIfBlank(d.medication_how_taken),
      medication_support: nullIfBlank(d.medication_support),
      medication_frequency: nullIfBlank(d.medication_frequency),
    }),
    "Could not save the medication support. Please try again.",
  );
  const { draft, setDraft } = section;

  return (
    <EditableCard
      title="My Medication"
      subtitle="How medication is supported. Medicines and every dose are in the Medications tab."
      formId="edit-my-medication-form"
      isOpen={section.isOpen}
      onOpenChange={section.onOpenChange}
      isSaving={section.isSaving}
      error={section.error}
      onSubmit={section.onSubmit}
      headerExtra={
        <Button variant="secondary" className="px-3 py-1.5" onClick={() => onOpenTab("medications")}>
          Medications
        </Button>
      }
      form={
        <>
          <FormField label="Where my medication is stored" htmlFor="mm-storage">
            <Textarea
              id="mm-storage"
              placeholder="e.g. Controlled drugs in a locked box; everything else in the kitchen cupboard."
              value={draft.medication_storage}
              onChange={(e) => setDraft({ ...draft, medication_storage: e.target.value })}
            />
          </FormField>
          <FormField label="How I take my medication" htmlFor="mm-how">
            <Textarea
              id="mm-how"
              placeholder="e.g. Tablets with water; I can't swallow large capsules."
              value={draft.medication_how_taken}
              onChange={(e) => setDraft({ ...draft, medication_how_taken: e.target.value })}
            />
          </FormField>
          <FormField label="Support carers must provide" htmlFor="mm-support">
            <Textarea
              id="mm-support"
              placeholder="e.g. Carers must administer all my medication."
              value={draft.medication_support}
              onChange={(e) => setDraft({ ...draft, medication_support: e.target.value })}
            />
          </FormField>
          <FormField label="Frequency of my medication" htmlFor="mm-frequency">
            <Textarea
              id="mm-frequency"
              placeholder="e.g. Four times a day at roughly 4-hour intervals"
              value={draft.medication_frequency}
              onChange={(e) => setDraft({ ...draft, medication_frequency: e.target.value })}
            />
          </FormField>
          <button
            type="button"
            className="-mt-2 text-sm font-medium text-teal hover:text-teal/80"
            onClick={() => setDraft({ ...draft, medication_frequency: REFER_TO_EMAR })}
          >
            Use “{REFER_TO_EMAR}”
          </button>
        </>
      }
    >
      <dl>
        <TextBlock label="Where my medication is stored" value={serviceUser.medication_storage} />
        <TextBlock label="How I take my medication" value={serviceUser.medication_how_taken} />
        <TextBlock label="Support carers must provide" value={serviceUser.medication_support} />
        <TextBlock label="Frequency of my medication" value={serviceUser.medication_frequency} />
        <InfoRow
          label="Pharmacy"
          value={pharmacies.length > 0 ? pharmacies.map((p) => [p.organisation || p.name, contactNumbers(p)].filter(Boolean).join(" · ")).join("; ") : null}
        />
        <InfoRow label="Active medicines" value={medications ? `${activeCount}` : null} />
      </dl>
    </EditableCard>
  );
}

function AboutMyVisitsCard({ serviceUser }: { serviceUser: ServiceUser }) {
  const section = useSectionForm(
    serviceUser,
    () => ({
      carer_preferences: serviceUser.carer_preferences ?? "",
      visit_pattern: serviceUser.visit_pattern ?? "",
      carers_per_visit: serviceUser.carers_per_visit ? String(serviceUser.carers_per_visit) : "",
      carers_per_visit_notes: serviceUser.carers_per_visit_notes ?? "",
      immediate_risks: serviceUser.immediate_risks ?? [],
    }),
    (d) => ({
      carer_preferences: nullIfBlank(d.carer_preferences),
      visit_pattern: nullIfBlank(d.visit_pattern),
      carers_per_visit: d.carers_per_visit ? Number(d.carers_per_visit) : null,
      carers_per_visit_notes: nullIfBlank(d.carers_per_visit_notes),
      immediate_risks: d.immediate_risks,
    }),
    "Could not save the visit information. Please try again.",
  );
  const { draft, setDraft } = section;
  const risks = serviceUser.immediate_risks ?? [];

  return (
    <EditableCard
      title="About My Visits"
      formId="edit-about-my-visits-form"
      isOpen={section.isOpen}
      onOpenChange={section.onOpenChange}
      isSaving={section.isSaving}
      error={section.error}
      onSubmit={section.onSubmit}
      form={
        <>
          <FormField label="Carer preferences" htmlFor="av-preferences">
            <Textarea
              id="av-preferences"
              placeholder="e.g. Male carers only"
              value={draft.carer_preferences}
              onChange={(e) => setDraft({ ...draft, carer_preferences: e.target.value })}
            />
          </FormField>
          <FormField label="Number and pattern of visits" htmlFor="av-pattern">
            <Textarea
              id="av-pattern"
              placeholder="e.g. 4 visits a day: morning, lunch, teatime and bedtime"
              value={draft.visit_pattern}
              onChange={(e) => setDraft({ ...draft, visit_pattern: e.target.value })}
            />
          </FormField>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField label="Carers per visit" htmlFor="av-carers">
              <Select
                id="av-carers"
                value={draft.carers_per_visit}
                onChange={(e) => setDraft({ ...draft, carers_per_visit: e.target.value })}
              >
                <option value="">Not set</option>
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </FormField>
            <div className="sm:col-span-2">
              <FormField label="About the carers per visit" htmlFor="av-carers-notes">
                <Input
                  id="av-carers-notes"
                  placeholder="e.g. Not to enter by themselves"
                  value={draft.carers_per_visit_notes}
                  onChange={(e) => setDraft({ ...draft, carers_per_visit_notes: e.target.value })}
                />
              </FormField>
            </div>
          </div>
          <FormField label="Immediate risks" htmlFor="av-risks">
            <TagInput
              id="av-risks"
              value={draft.immediate_risks}
              onChange={(immediate_risks) => setDraft({ ...draft, immediate_risks })}
              suggestions={IMMEDIATE_RISK_SUGGESTIONS}
              suggestionNoun="common risk"
              placeholder="Type any other risk and press Enter"
            />
          </FormField>
        </>
      }
    >
      <dl>
        <TextBlock label="Carer preferences" value={serviceUser.carer_preferences} />
        <TextBlock label="Number and pattern of visits" value={serviceUser.visit_pattern} />
        <TextBlock label="Carers per visit" value={carersPerVisitText(serviceUser)} />
        <div className="py-2.5">
          <dt className="mb-1 text-sm text-inksoft">Immediate risks</dt>
          <dd>
            {risks.length === 0 ? (
              <span className="text-sm text-inksoft italic">None recorded</span>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {risks.map((risk) => (
                  <StatusBadge key={risk} label={risk} tone="danger" />
                ))}
              </div>
            )}
          </dd>
        </div>
      </dl>
    </EditableCard>
  );
}

const CARE_NOTE_FIELDS = [
  { field: "preferred_routines", label: "Preferred routines" },
  { field: "behavioural_considerations", label: "Behavioural considerations" },
  { field: "cultural_preferences", label: "Cultural preferences" },
  { field: "religious_requirements", label: "Religious requirements" },
] as const;

type CareNoteField = (typeof CARE_NOTE_FIELDS)[number]["field"];

function CareNotesCard({ serviceUser }: { serviceUser: ServiceUser }) {
  const section = useSectionForm(
    serviceUser,
    () => Object.fromEntries(CARE_NOTE_FIELDS.map(({ field }) => [field, serviceUser[field] ?? ""])) as Record<CareNoteField, string>,
    (d) => Object.fromEntries(CARE_NOTE_FIELDS.map(({ field }) => [field, nullIfBlank(d[field])])),
    "Could not save these care notes. Please try again.",
  );

  return (
    <EditableCard
      title="Care Notes"
      subtitle="For staff — not included in the printable profile"
      formId="edit-care-notes-form"
      isOpen={section.isOpen}
      onOpenChange={section.onOpenChange}
      isSaving={section.isSaving}
      error={section.error}
      onSubmit={section.onSubmit}
      form={CARE_NOTE_FIELDS.map(({ field, label }) => (
        <FormField key={field} label={label} htmlFor={`cn-${field}`}>
          <Textarea
            id={`cn-${field}`}
            value={section.draft[field]}
            onChange={(e) => section.setDraft({ ...section.draft, [field]: e.target.value })}
          />
        </FormField>
      ))}
    >
      <dl>
        {CARE_NOTE_FIELDS.map(({ field, label }) => (
          <TextBlock key={field} label={label} value={serviceUser[field]} />
        ))}
      </dl>
    </EditableCard>
  );
}

/** Care manager and carers. Anyone newly added is emailed by the API. */
function CareTeamCard({ serviceUser }: { serviceUser: ServiceUser }) {
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const updateServiceUser = useUpdateServiceUser(serviceUser.id);
  const { data: staff, isLoading: isLoadingStaff } = useStaff(1, 500);
  const currentCarerIds = (serviceUser.carers ?? []).map((c) => c.id);
  const [managerId, setManagerId] = useState<number | "">(serviceUser.care_manager_id ?? "");
  const [carerIds, setCarerIds] = useState<number[]>(currentCarerIds);

  const staffMembers = staff?.data ?? [];
  // Inactive staff can't be newly picked, but stay listed while still on the team.
  const selectable = staffMembers.filter(
    (s) => s.employment_status !== "inactive" || carerIds.includes(s.user_id) || s.user_id === managerId,
  );
  const managerName = staffMembers.find((s) => s.user_id === serviceUser.care_manager_id)?.name;

  function onOpenChange(open: boolean) {
    if (open) {
      setManagerId(serviceUser.care_manager_id ?? "");
      setCarerIds(currentCarerIds);
      setError(null);
    }
    setIsOpen(open);
  }

  function toggleCarer(userId: number, checked: boolean) {
    setCarerIds((prev) => (checked ? [...prev, userId] : prev.filter((id) => id !== userId)));
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await updateServiceUser.mutateAsync({ care_manager_id: managerId === "" ? null : managerId, carer_ids: carerIds });
      setIsOpen(false);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save the care team. Please try again."));
    }
  }

  return (
    <EditableCard
      title="Care Team"
      formId="edit-care-team-form"
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isSaving={updateServiceUser.isPending}
      error={error}
      onSubmit={handleSave}
      form={
        isLoadingStaff ? (
          // Until staff load, the dropdown would show "Unassigned" for a client who has a manager.
          <p className="text-sm text-inksoft">Loading staff…</p>
        ) : (
          <>
            <FormField label="Care manager" htmlFor="ct-manager">
              <Select id="ct-manager" value={managerId} onChange={(e) => setManagerId(e.target.value ? Number(e.target.value) : "")}>
                <option value="">Unassigned</option>
                {selectable.map((s) => (
                  <option key={s.id} value={s.user_id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <fieldset className="mb-2">
              <legend className="mb-2 text-sm font-medium text-ink">Carers</legend>
              {selectable.length === 0 ? (
                <p className="text-sm text-inksoft">No staff found.</p>
              ) : (
                <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                  {selectable.map((s) => (
                    <Checkbox
                      key={s.id}
                      id={`ct-carer-${s.user_id}`}
                      label={s.job_title ? `${s.name} — ${s.job_title}` : s.name}
                      checked={carerIds.includes(s.user_id)}
                      onChange={(e) => toggleCarer(s.user_id, e.target.checked)}
                    />
                  ))}
                </div>
              )}
            </fieldset>
            <p className="text-xs text-inksoft">Anyone newly added is emailed to let them know.</p>
          </>
        )
      }
    >
      <dl>
        <InfoRow label="Care manager" value={managerName ?? (serviceUser.care_manager_id ? "Assigned" : null)} />
        <div className="py-2 text-sm">
          <dt className="mb-1 text-inksoft">Carers</dt>
          <dd className="font-medium text-ink">
            {(serviceUser.carers ?? []).length > 0 ? (serviceUser.carers ?? []).map((c) => c.name).join(", ") : "—"}
          </dd>
        </div>
      </dl>
    </EditableCard>
  );
}
