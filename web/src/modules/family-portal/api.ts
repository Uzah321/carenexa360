import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../lib/api-client";
import type { ServiceUser } from "../../lib/types";
import type { ConcernCategory, FamilyConcern, FamilyPortalDetail } from "./types";

export function useFamilyServiceUsers() {
  return useQuery({
    queryKey: ["family-portal", "list"],
    queryFn: async () => {
      const { data } = await apiClient.get<{ data: ServiceUser[] }>("/family-portal");
      return data.data;
    },
  });
}

export function useFamilyServiceUserDetail(serviceUserId: number | null) {
  return useQuery({
    queryKey: ["family-portal", serviceUserId],
    queryFn: async () => {
      const { data } = await apiClient.get<FamilyPortalDetail>(`/family-portal/${serviceUserId}`);
      return data;
    },
    enabled: Boolean(serviceUserId),
  });
}

export function useRaiseFamilyConcern(serviceUserId: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { category: ConcernCategory; description: string }) => {
      const { data } = await apiClient.post<{ data: FamilyConcern }>(`/family-portal/${serviceUserId}/concerns`, input);
      return data.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["family-portal", serviceUserId] }),
  });
}

/**
 * Relatives can't use the staff download route (it's staff-only), so shared
 * documents come through the portal's own, scoped to this relative.
 */
export async function downloadFamilyDocument(serviceUserId: number, documentId: number, filename: string) {
  const response = await apiClient.get(`/family-portal/${serviceUserId}/documents/${documentId}/download`, {
    responseType: "blob",
  });
  const url = window.URL.createObjectURL(response.data as Blob);
  const link = window.document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.URL.revokeObjectURL(url);
}
