import { escapeHtml as esc, fileSlug, htmlDocument, printHtmlDocument } from "../../lib/htmlDocument";
import { formatDate, formatDateTime, getTenantPreferences } from "../../lib/preferences";
import { sanitizeDocument } from "../../lib/richText";
import type { ServiceUser } from "../../lib/types";

const STYLES = `
  .report h1 { font-size: 17pt; margin: 12pt 0 4pt; }
  .report h2 { font-size: 14pt; margin: 10pt 0 4pt; padding: 0; border: 0; color: inherit; }
  .report h3 { font-size: 12pt; margin: 8pt 0 3pt; }
  .report { font-size: 11pt; }
  .report p { margin: 0 0 6pt; }
  .report ul, .report ol { margin: 0 0 6pt; padding-left: 20pt; }
  .report hr { border: 0; border-top: 1px solid #c8c8c8; }
`;

export interface PrintableRiskAssessment {
  version: number;
  risk_name: string;
  risk_triggers: string;
  risk_management: string;
  report?: string | null;
  saved_at: string;
  saved_by_name?: string | null;
}

/** Opens the print dialog, laid out like the PDF the API makes (RiskAssessmentPdf). */
export function printRiskAssessment(assessment: PrintableRiskAssessment, serviceUser: ServiceUser): void {
  const name = `${serviceUser.first_name} ${serviceUser.last_name}`;
  const row = (label: string, value: string | null) => (value ? `<tr><th>${esc(label)}</th><td>${esc(value)}</td></tr>` : "");
  const text = (value: string) => esc(value).replaceAll("\n", "<br>");
  const report = sanitizeDocument(assessment.report);

  const body = `
  <p class="meta">${esc(getTenantPreferences().name)}</p>
  <h1>Risk Assessment: ${esc(assessment.risk_name)}</h1>
  <table class="kv">
    ${row("Client", name)}
    ${row("Date of birth", serviceUser.date_of_birth ? formatDate(serviceUser.date_of_birth) : null)}
    ${row("NHS number", serviceUser.nhs_number)}
    ${row("Version", `${assessment.version}, saved ${formatDateTime(assessment.saved_at)}${assessment.saved_by_name ? ` by ${assessment.saved_by_name}` : ""}`)}
  </table>
  <h2>Risk triggers</h2><p>${text(assessment.risk_triggers)}</p>
  <h2>Risk management</h2><p>${text(assessment.risk_management)}</p>
  ${report ? `<h2>Report</h2><div class="report">${report}</div>` : ""}`;

  printHtmlDocument(htmlDocument(`Risk Assessment: ${assessment.risk_name}`, body, STYLES), fileSlug(`risk-assessment-${name}-${assessment.risk_name}`));
}
