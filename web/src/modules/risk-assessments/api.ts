import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../lib/api-client";
import type { RiskAssessment, RiskAssessmentVersion } from "../../lib/types";

export interface RiskAssessmentInput {
  risk_name: string;
  risk_triggers: string;
  risk_management: string;
  /** HTML from the document editor. */
  report: string | null;
}

const listKey = (serviceUserId: number) => ["service-users", serviceUserId, "risk-assessments"];

export function useRiskAssessments(serviceUserId: number) {
  return useQuery({
    queryKey: listKey(serviceUserId),
    queryFn: async () => {
      const { data } = await apiClient.get<{ data: RiskAssessment[] }>(`/service-users/${serviceUserId}/risk-assessments`);
      return data.data;
    },
    enabled: Boolean(serviceUserId),
  });
}

export function useRiskAssessment(id: number) {
  return useQuery({
    queryKey: ["risk-assessments", id],
    queryFn: async () => {
      const { data } = await apiClient.get<{ data: RiskAssessment }>(`/risk-assessments/${id}`);
      return data.data;
    },
    // Someone else may have saved since: opening one always asks for the latest.
    refetchOnMount: "always",
  });
}

export function useRiskAssessmentVersions(id: number) {
  return useQuery({
    queryKey: ["risk-assessments", id, "versions"],
    queryFn: async () => {
      const { data } = await apiClient.get<{ data: RiskAssessmentVersion[] }>(`/risk-assessments/${id}/versions`);
      return data.data;
    },
  });
}

/** Puts the saved copy on screen straight away and refreshes the list and history behind it. */
function useStoreSaved(serviceUserId: number) {
  const queryClient = useQueryClient();
  return (saved: RiskAssessment) => {
    queryClient.setQueryData(["risk-assessments", saved.id], saved);
    queryClient.setQueryData<RiskAssessment[]>(listKey(serviceUserId), (list) => list && [saved, ...list.filter((item) => item.id !== saved.id)]);
    void queryClient.invalidateQueries({ queryKey: ["risk-assessments", saved.id, "versions"] });
    void queryClient.invalidateQueries({ queryKey: listKey(serviceUserId) });
  };
}

/** Adds one, or saves the next version of `existing`. */
export function useSaveRiskAssessment(serviceUserId: number) {
  const onSuccess = useStoreSaved(serviceUserId);
  return useMutation({
    mutationFn: async ({ input, existing }: { input: RiskAssessmentInput; existing: RiskAssessment | null }) => {
      const { data } = existing
        ? await apiClient.patch<{ data: RiskAssessment }>(`/risk-assessments/${existing.id}`, { ...input, base_version: existing.version })
        : await apiClient.post<{ data: RiskAssessment }>(`/service-users/${serviceUserId}/risk-assessments`, input);
      return data.data;
    },
    onSuccess,
  });
}

export function useArchiveRiskAssessment(serviceUserId: number) {
  const onSuccess = useStoreSaved(serviceUserId);
  return useMutation({
    mutationFn: async ({ id, archived }: { id: number; archived: boolean }) => {
      const { data } = await apiClient.patch<{ data: RiskAssessment }>(`/risk-assessments/${id}/${archived ? "archive" : "restore"}`);
      return data.data;
    },
    onSuccess,
  });
}

/** Downloads the PDF: the current version, or an earlier one. */
export async function downloadRiskAssessmentPdf(id: number, version?: number): Promise<void> {
  const response = await apiClient.get<Blob>(`/risk-assessments/${id}/pdf`, { responseType: "blob", params: version ? { version } : {} });
  const name = /filename="([^"]+)"/.exec(String(response.headers["content-disposition"] ?? ""))?.[1] ?? "risk-assessment.pdf";
  const url = URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
