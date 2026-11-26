import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../lib/api-client";

export interface GeneratedReportColumn {
  key: string;
  label: string;
}

export interface GeneratedReport {
  key: string;
  title: string;
  generated_at: string;
  filters: { from: string; to: string; branch_id: number | null; service_user_id: number | null };
  columns: GeneratedReportColumn[];
  rows: Record<string, string | number>[];
}

export function useGenerateReport(
  reportKey: string | null,
  from: string,
  to: string,
  branchId: number | null,
  serviceUserId: number | null = null,
) {
  return useQuery({
    queryKey: ["reports", "generate", reportKey, from, to, branchId, serviceUserId],
    queryFn: async () => {
      const { data } = await apiClient.get<GeneratedReport>("/reports/generate", {
        params: { key: reportKey, from, to, branch_id: branchId ?? undefined, service_user_id: serviceUserId ?? undefined },
      });
      return data;
    },
    enabled: Boolean(reportKey),
  });
}
