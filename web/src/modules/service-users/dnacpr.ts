import type { ResuscitationStatus } from "../../lib/types";

/** Mirrors ResuscitationRecord::DOCUMENT_CATEGORY on the API. */
export const DNACPR_CATEGORY = "DNACPR / ReSPECT";

export const DNACPR_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

const MAX_BYTES = 20 * 1024 * 1024;

/** What each status means, shown under the dropdown so nobody has to guess. */
export const DNACPR_STATUS_HELP: Record<ResuscitationStatus, string> = {
  for_resuscitation: "There is no DNACPR decision. CPR would be attempted.",
  dnacpr: "A clinician has signed a DNACPR decision. The form has to be uploaded with it.",
  not_confirmed: "Use this while you're finding out, including when you've been told of a decision but haven't seen the form. Say so in the notes.",
};

/** Why this file can't be the form, or null when it can. */
export function dnacprFileProblem(file: File): string | null {
  if (!DNACPR_ACCEPT.split(",").includes(file.type)) return "The form must be a PDF or an image (JPG, PNG or WebP).";
  if (file.size > MAX_BYTES) return "That file is over 20 MB. Please choose a smaller one.";
  return null;
}
