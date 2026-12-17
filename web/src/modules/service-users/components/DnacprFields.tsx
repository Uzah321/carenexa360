import { useState } from "react";
import { FileUpload, FormField, Select, Textarea } from "../../../design-system";
import { RESUSCITATION_STATUSES, type ResuscitationStatus } from "../../../lib/types";
import { RESUSCITATION_LABELS } from "../../medical-history/categories";
import { DNACPR_ACCEPT, DNACPR_STATUS_HELP, dnacprFileProblem } from "../dnacpr";

export interface DnacprValue {
  resuscitation_status: ResuscitationStatus | "";
  resuscitation_notes: string;
  dnacpr_document: File | null;
}

/** Messages for whatever still has to be answered before this can be saved. */
export function dnacprErrors(value: DnacprValue, hasFormOnRecord = false): Record<string, string> {
  return {
    ...(value.resuscitation_status === "" ? { resuscitation_status: "Choose the DNACPR status. If it isn't known yet, choose \"Not yet confirmed\"." } : {}),
    ...(value.resuscitation_status === "dnacpr" && !value.dnacpr_document && !hasFormOnRecord
      ? { dnacpr_document: "Upload the DNACPR form to record this decision." }
      : {}),
  };
}

/** The DNACPR status, its form when there's a decision, and any notes. */
export function DnacprFields({
  idPrefix,
  value,
  onChange,
  errors,
  currentFormName,
}: {
  idPrefix: string;
  value: DnacprValue;
  onChange: (value: DnacprValue) => void;
  errors: Record<string, string>;
  /** The form already supporting a decision in place, if there is one. */
  currentFormName?: string | null;
}) {
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  // Each clears once it's been answered.
  const statusError = value.resuscitation_status ? undefined : errors.resuscitation_status;
  const formError = fileProblem ?? (value.dnacpr_document ? undefined : errors.dnacpr_document);

  return (
    <>
      <FormField
        label="DNACPR status"
        htmlFor={`${idPrefix}-dnacpr-status`}
        required
        error={statusError}
        hint={value.resuscitation_status ? DNACPR_STATUS_HELP[value.resuscitation_status] : undefined}
      >
        <Select
          id={`${idPrefix}-dnacpr-status`}
          aria-required
          aria-invalid={Boolean(statusError)}
          value={value.resuscitation_status}
          onChange={(e) => {
            const status = e.target.value as DnacprValue["resuscitation_status"];
            setFileProblem(null);
            onChange({ ...value, resuscitation_status: status, dnacpr_document: status === "dnacpr" ? value.dnacpr_document : null });
          }}
        >
          <option value="">Choose a status…</option>
          {RESUSCITATION_STATUSES.map((status) => (
            <option key={status} value={status}>
              {RESUSCITATION_LABELS[status]}
            </option>
          ))}
        </Select>
      </FormField>

      {value.resuscitation_status === "dnacpr" && (
        <FormField
          label={currentFormName ? "Replace the DNACPR form" : "DNACPR form"}
          htmlFor={`${idPrefix}-dnacpr-form`}
          required={!currentFormName}
          error={formError}
          hint={
            currentFormName
              ? `On record: ${currentFormName}. Only choose a file if there's a newer form.`
              : "The signed DNACPR or ReSPECT form: a PDF, or a clear photo or scan of every page."
          }
        >
          <FileUpload
            accept={DNACPR_ACCEPT}
            onSelect={(file) => {
              const problem = dnacprFileProblem(file);
              setFileProblem(problem);
              onChange({ ...value, dnacpr_document: problem ? null : file });
            }}
          />
        </FormField>
      )}

      <FormField label="DNACPR, ReSPECT and advance decision notes" htmlFor={`${idPrefix}-dnacpr-notes`}>
        <Textarea
          id={`${idPrefix}-dnacpr-notes`}
          rows={2}
          placeholder="Who agreed it and when, and where the original form is kept"
          value={value.resuscitation_notes}
          onChange={(e) => onChange({ ...value, resuscitation_notes: e.target.value })}
        />
      </FormField>
    </>
  );
}
