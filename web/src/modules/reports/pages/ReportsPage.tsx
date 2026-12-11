import { Download } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Alert, Card, CardBody, CardHeader, DataTable, EmptyState, PageHeader, Select, type Column } from "../../../design-system";
import { useAuth } from "../../../lib/auth-context";
import { useBranches } from "../../organization/api";
import { useServiceUsers } from "../../service-users/api";
import { useGenerateReport, type GeneratedReport } from "../api";
import { downloadReportPdf } from "../reportPdf";
import { visibleReportCatalog, type ReportDef } from "../reportCatalog";
import { startOfMonthIso, todayIso } from "../../../lib/dates";
import { branchOptionLabel } from "../../organization/branchLabel";

function firstAvailable(reports: ReportDef[]): ReportDef | null {
  return reports.find((r) => r.key) ?? null;
}

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The generated report as a CSV file — opens straight in Excel for invoicing, payroll checks and audits. */
function downloadCsv(report: GeneratedReport) {
  const lines = [
    report.columns.map((c) => csvCell(c.label)).join(","),
    ...report.rows.map((row) => report.columns.map((c) => csvCell(row[c.key])).join(",")),
  ];
  // Leading BOM so Excel reads it as UTF-8 (names, "–" dashes, "£").
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${report.key}_${report.filters.from}_to_${report.filters.to}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Categories whose reports are about staff: a client narrows them to that client's carers. */
const STAFF_CATEGORIES = ["staff_workforce", "training_compliance", "rostering"];

export function ReportsPage() {
  const { user, hasAnyRole } = useAuth();
  const catalog = useMemo(() => visibleReportCatalog(hasAnyRole), [hasAnyRole]);
  const [categoryKey, setCategoryKey] = useState(catalog[0].key);
  const category = catalog.find((c) => c.key === categoryKey) ?? catalog[0];

  const [selectedLabel, setSelectedLabel] = useState<string | null>(firstAvailable(category.reports)?.label ?? null);
  const selectedReport = category.reports.find((r) => r.label === selectedLabel) ?? null;

  const [from, setFrom] = useState(startOfMonthIso);
  const [to, setTo] = useState(todayIso);
  const [branchId, setBranchId] = useState<number | null>(null);
  const [clientId, setClientId] = useState<number | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const { data: branches } = useBranches(user?.tenant_id ?? 0);
  const { data: clientsData } = useServiceUsers(1, { perPage: 200 });
  const clients = useMemo(
    () =>
      [...(clientsData?.data ?? [])].sort((a, b) =>
        `${a.first_name} ${a.last_name}`.localeCompare(`${b.first_name} ${b.last_name}`),
      ),
    [clientsData],
  );

  // Every report can be narrowed to one client; a one-client report waits
  // until a client is picked.
  const activeReport = catalog.flatMap((c) => c.reports).find((r) => r.key === activeKey) ?? null;
  const waitingForClient = activeReport?.client === "required" && !clientId;
  const { data: report, isLoading, isFetching, isError } = useGenerateReport(
    waitingForClient ? null : activeKey,
    from,
    to,
    branchId,
    clientId,
  );
  const needsClientPicked = selectedReport?.client === "required" && !clientId;
  // Staff reports narrow to the carers who look after the client, not to records about them.
  const isStaffCategory = STAFF_CATEGORIES.includes(categoryKey);

  // Switching category resets to that category's first real report and
  // clears whatever was previously generated — a stale report from a
  // different category shouldn't linger on screen.
  useEffect(() => {
    setSelectedLabel(firstAvailable(category.reports)?.label ?? null);
    setActiveKey(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryKey]);

  const columns: Column<Record<string, string | number>>[] = useMemo(
    () =>
      (report?.columns ?? []).map((col) => ({
        key: col.key,
        header: col.label,
        render: (row) => row[col.key] ?? "—",
      })),
    [report],
  );

  const reportBranchId = report?.filters.branch_id;
  const branchName = reportBranchId ? (branches?.data ?? []).find((b) => b.id === reportBranchId)?.name : null;
  const reportClient = report?.filters.service_user_id
    ? clients.find((c) => c.id === report.filters.service_user_id)
    : null;

  const [isMakingPdf, setIsMakingPdf] = useState(false);
  const [pdfError, setPdfError] = useState(false);

  async function handleDownloadPdf(current: GeneratedReport) {
    setPdfError(false);
    setIsMakingPdf(true);
    try {
      await downloadReportPdf(current, {
        organisation: user?.tenant?.name ?? null,
        branch: branchName ?? null,
        client: reportClient ? `${reportClient.first_name} ${reportClient.last_name}` : null,
      });
    } catch {
      setPdfError(true);
    } finally {
      setIsMakingPdf(false);
    }
  }

  // Report rows have no stable id of their own — tag each with a synthetic
  // index key for React/DataTable's benefit. Columns are rendered from
  // `report.columns` only, so this extra field never shows up as data.
  const keyedRows = useMemo(
    () => (report?.rows ?? []).map((row, index) => ({ ...row, __rowKey: index })),
    [report],
  );

  return (
    <div>
      <div className="print:hidden">
        <PageHeader
          title="Reports"
          description="Choose a report, filter by date, generate it, then download it as a PDF or a CSV spreadsheet."
        />

        <Card className="mb-4">
          <CardBody>
            <div
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6"
            >
              <div>
                <label className="mb-1 block text-xs font-semibold text-inksoft">Category</label>
                <Select value={categoryKey} onChange={(e) => setCategoryKey(e.target.value)}>
                  {catalog.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-inksoft">Report</label>
                <Select value={selectedLabel ?? ""} onChange={(e) => setSelectedLabel(e.target.value)}>
                  {category.reports.map((r) => (
                    <option key={r.label} value={r.label} disabled={!r.key}>
                      {r.label}
                      {!r.key ? " (Coming soon)" : ""}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-inksoft">From</label>
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm shadow-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-inksoft">To</label>
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm shadow-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-inksoft">Branch</label>
                <Select
                  value={branchId ?? ""}
                  onChange={(e) => setBranchId(e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">All Branches</option>
                  {(branches?.data ?? []).map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branchOptionLabel(branch)}
                    </option>
                  ))}
                </Select>
              </div>
              {selectedReport && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-inksoft">Client</label>
                  <Select
                    value={clientId ?? ""}
                    onChange={(e) => setClientId(e.target.value ? Number(e.target.value) : null)}
                  >
                    <option value="">{selectedReport.client === "required" ? "Choose a client…" : "All clients"}</option>
                    {clients.map((client) => (
                      <option key={client.id} value={client.id}>
                        {client.first_name} {client.last_name}
                        {client.status && client.status !== "active" ? ` (${client.status})` : ""}
                      </option>
                    ))}
                  </Select>
                  {clientId && isStaffCategory && (
                    <p className="mt-1 text-xs text-inksoft">Shows the carers who look after this client.</p>
                  )}
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!selectedReport?.key || needsClientPicked}
                onClick={() => setActiveKey(selectedReport?.key ?? null)}
                className="rounded-lg bg-teal px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-teal/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Generate Report
              </button>
              {report && (
                <button
                  type="button"
                  onClick={() => void handleDownloadPdf(report)}
                  disabled={isMakingPdf || isFetching}
                  title="The whole report as a PDF file"
                  className="flex items-center gap-1.5 rounded-lg bg-tealtint px-4 py-2 text-sm font-semibold text-teal transition-colors duration-150 hover:bg-tealtint/80 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Download className="h-4 w-4" aria-hidden />
                  {isMakingPdf ? "Making PDF…" : "Download PDF"}
                </button>
              )}
              {report && (
                <button
                  type="button"
                  onClick={() => downloadCsv(report)}
                  disabled={report.rows.length === 0}
                  title="A spreadsheet of this report — opens in Excel"
                  className="flex items-center gap-1.5 rounded-lg bg-tealtint px-4 py-2 text-sm font-semibold text-teal transition-colors duration-150 hover:bg-tealtint/80 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Download className="h-4 w-4" aria-hidden />
                  Download CSV
                </button>
              )}
            </div>

            {!selectedReport?.key && (
              <p className="mt-3 text-sm text-inksoft">This report isn't wired up to real data yet — pick another one from the list.</p>
            )}
            {selectedReport?.key && needsClientPicked && (
              <p className="mt-3 text-sm text-inksoft">This report covers one person. Choose a client, then generate it.</p>
            )}
          </CardBody>
        </Card>
      </div>

      {isError && (
        <div className="mb-4 print:hidden">
          <Alert tone="danger">Couldn't generate that report. Please try again.</Alert>
        </div>
      )}

      {pdfError && (
        <div className="mb-4 print:hidden">
          <Alert tone="danger">Couldn't make the PDF. Please try again.</Alert>
        </div>
      )}

      {(isLoading || isFetching) && activeKey && (
        <Card>
          <CardBody>Generating…</CardBody>
        </Card>
      )}

      {report && !isLoading && (
        <Card className="print-avoid-break">
          <CardHeader>
            <div>
              <p className="font-display text-lg font-bold text-ink">{report.title}</p>
              <p className="text-xs text-inksoft">
                {report.filters.from} to {report.filters.to}
                {branchName ? ` · ${branchName}` : ""}
                {reportClient ? ` · ${reportClient.first_name} ${reportClient.last_name}` : ""}{" "}
                · {report.rows.length} record{report.rows.length === 1 ? "" : "s"}
              </p>
            </div>
          </CardHeader>
          <CardBody>
            {report.rows.length === 0 ? (
              <EmptyState message="No data found for this report and date range." />
            ) : (
              <DataTable columns={columns} rows={keyedRows} rowKey={(row) => row.__rowKey} />
            )}
          </CardBody>
        </Card>
      )}

      {!report && !isLoading && !isFetching && (
        <div className="print:hidden">
          <EmptyState message="Choose a report and click Generate Report to see the data." />
        </div>
      )}
    </div>
  );
}
