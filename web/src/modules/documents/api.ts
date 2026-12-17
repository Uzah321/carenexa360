import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../lib/api-client";
import type { CareDocument } from "../../lib/types";

export function useServiceUserDocuments(serviceUserId: number) {
  return useQuery({
    queryKey: ["service-users", serviceUserId, "documents"],
    queryFn: async () => {
      const { data } = await apiClient.get<{ data: CareDocument[] }>(
        `/service-users/${serviceUserId}/documents`,
      );
      return data.data;
    },
    enabled: Boolean(serviceUserId),
  });
}

export interface UploadDocumentInput {
  file: File;
  category?: string;
  expiry_date?: string;
}

/** Unbound version of the upload, for the one place a document needs
 * attaching to a service user that doesn't exist yet when the form opens —
 * the New Service User modal creates the record first, then calls this
 * directly with the id it got back, rather than going through a hook that
 * has to know the id up front. */
export async function uploadServiceUserDocument(serviceUserId: number, input: UploadDocumentInput) {
  const formData = new FormData();
  formData.append("file", input.file);
  if (input.category) formData.append("category", input.category);
  if (input.expiry_date) formData.append("expiry_date", input.expiry_date);

  const { data } = await apiClient.post<{ data: CareDocument }>(
    `/service-users/${serviceUserId}/documents`,
    formData,
    { headers: { "Content-Type": "multipart/form-data" } },
  );
  return data.data;
}

export function useUploadDocument(serviceUserId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UploadDocumentInput) => uploadServiceUserDocument(serviceUserId, input),
    onSuccess: () => {
      // The whole client, not just the list: a DNACPR form uploaded here
      // becomes the one supporting their decision.
      void queryClient.invalidateQueries({ queryKey: ["service-users", serviceUserId] });
    },
  });
}

export function useDeleteDocument(serviceUserId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (documentId: number) => {
      await apiClient.delete(`/documents/${documentId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["service-users", serviceUserId, "documents"] });
    },
  });
}

export function useStaffDocuments(staffId: number) {
  return useQuery({
    queryKey: ["staff", staffId, "documents"],
    queryFn: async () => {
      const { data } = await apiClient.get<{ data: CareDocument[] }>(`/staff/${staffId}/documents`);
      return data.data;
    },
    enabled: Boolean(staffId),
  });
}

export function useUploadStaffDocument(staffId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: UploadDocumentInput) => {
      const formData = new FormData();
      formData.append("file", input.file);
      if (input.category) formData.append("category", input.category);
      if (input.expiry_date) formData.append("expiry_date", input.expiry_date);

      const { data } = await apiClient.post<{ data: CareDocument }>(
        `/staff/${staffId}/documents`,
        formData,
        { headers: { "Content-Type": "multipart/form-data" } },
      );
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["staff", staffId, "documents"] });
    },
  });
}

export async function downloadDocument(documentId: number, filename: string) {
  const response = await apiClient.get(`/documents/${documentId}/download`, {
    responseType: "blob",
  });
  const url = window.URL.createObjectURL(response.data as Blob);
  const link = window.document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.URL.revokeObjectURL(url);
}

/** Types the API will show in the browser rather than only download. */
const VIEWABLE = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

export function canViewDocument(document: Pick<CareDocument, "mime_type">): boolean {
  return VIEWABLE.includes(document.mime_type ?? "");
}

/** Opens in a new tab. The browser sends the session cookie, so it's a plain link. */
export function documentViewUrl(documentId: number): string {
  return `/api/v1/documents/${documentId}/view`;
}
