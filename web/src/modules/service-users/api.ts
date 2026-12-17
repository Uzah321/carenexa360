import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../lib/api-client";
import type {
  LastingPowerOfAttorney,
  Paginated,
  ResuscitationStatus,
  ServiceUser,
  ServiceUserContact,
  ServiceUserContactType,
  SmokingStatus,
} from "../../lib/types";

export interface ServiceUserInput {
  branch_id?: number | null;
  care_manager_id?: number | null;
  /** The client's care team — replaces the whole list when sent. */
  carer_ids?: number[];
  first_name: string;
  last_name: string;
  preferred_name?: string | null;
  date_of_birth?: string | null;
  nhs_number?: string | null;
  gender?: string | null;
  language?: string | null;
  phone?: string | null;
  email?: string | null;
  address_line_1?: string | null;
  address_line_2?: string | null;
  town?: string | null;
  county?: string | null;
  postcode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  geofence_radius_meters?: number | null;
  funding_source?: string | null;
  status?: string;
  // Allergies, diagnoses, conditions and disabilities aren't sent — the API
  // builds them from the medical history (see modules/medical-history).
  no_known_allergies?: boolean;
  smoking_status?: SmokingStatus | null;
  alcohol_intake?: string | null;
  resuscitation_status?: ResuscitationStatus | null;
  resuscitation_notes?: string | null;
  /** The signed form, needed to record a DNACPR decision. */
  dnacpr_document?: File | null;
  mobility_notes?: string | null;
  communication_needs?: string | null;
  dietary_needs?: string | null;
  cultural_preferences?: string | null;
  religious_requirements?: string | null;
  behavioural_considerations?: string | null;
  preferred_routines?: string | null;
  capacity_consent_notes?: string | null;
  referring_hospital?: string | null;
  hospital_record_number?: string | null;
  discharge_date?: string | null;
  discharge_summary?: string | null;
  pronouns?: string | null;
  ethnicity?: string | null;
  interpreter_needs?: string | null;
  religious_background?: string | null;
  living_arrangements?: string | null;
  sensory_cognition_needs?: string | null;
  personal_care_needs?: string | null;
  medication_storage?: string | null;
  medication_how_taken?: string | null;
  medication_support?: string | null;
  medication_frequency?: string | null;
  carer_preferences?: string | null;
  visit_pattern?: string | null;
  carers_per_visit?: number | null;
  carers_per_visit_notes?: string | null;
  immediate_risks?: string[];
}

/**
 * A client's details with a file have to go as a form rather than JSON. A
 * form only carries text, so nulls go as blanks and booleans as 1 or 0,
 * which the API reads the same way.
 */
function withFile(input: Partial<ServiceUserInput>): FormData {
  const form = new FormData();
  const add = (key: string, value: unknown) => {
    if (value === undefined) return;
    if (Array.isArray(value)) value.forEach((item, i) => add(`${key}[${i}]`, item));
    else if (value instanceof File) form.append(key, value);
    else if (typeof value === "boolean") form.append(key, value ? "1" : "0");
    else form.append(key, value === null ? "" : String(value));
  };
  for (const [key, value] of Object.entries(input)) add(key, value);
  return form;
}

export interface ServiceUserFilters {
  search?: string;
  status?: string;
  /** Defaults to the API's 15; raise it where a page needs the whole list at once. */
  perPage?: number;
}

export function useServiceUsers(page: number, filters: ServiceUserFilters = {}) {
  const search = filters.search?.trim() ?? "";
  const status = filters.status ?? "";
  const perPage = filters.perPage;

  return useQuery({
    // Namespaced with "list" so this never collides with useServiceUser's
    // ["service-users", id] cache key when page and id happen to match
    // (e.g. both 1) — TanStack Query treats identical key arrays as the
    // same cache entry regardless of what shape of data each hook expects.
    queryKey: ["service-users", "list", page, search, status, perPage],
    queryFn: async () => {
      const { data } = await apiClient.get<Paginated<ServiceUser>>("/service-users", {
        // Omitted rather than sent empty, so "no filter" stays a clean URL
        // and the API's defaults apply.
        params: {
          page,
          ...(search ? { search } : {}),
          ...(status ? { status } : {}),
          ...(perPage ? { per_page: perPage } : {}),
        },
      });
      return data;
    },
  });
}

export function useServiceUser(id: number) {
  return useQuery({
    queryKey: ["service-users", id],
    queryFn: async () => {
      const { data } = await apiClient.get<{ data: ServiceUser }>(`/service-users/${id}`);
      return data.data;
    },
    enabled: Boolean(id),
  });
}

export function useCreateServiceUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ServiceUserInput) => {
      const { data } = await apiClient.post<{ data: ServiceUser }>("/service-users", input.dnacpr_document ? withFile(input) : input);
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["service-users"] });
    },
  });
}

export function useUpdateServiceUser(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: Partial<ServiceUserInput>) => {
      if (!input.dnacpr_document) {
        const { data } = await apiClient.patch<{ data: ServiceUser }>(`/service-users/${id}`, input);
        return data.data;
      }
      // PHP only reads uploads from a POST, so the method goes in the form.
      const form = withFile(input);
      form.append("_method", "PATCH");
      const { data } = await apiClient.post<{ data: ServiceUser }>(`/service-users/${id}`, form);
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["service-users", id] });
      void queryClient.invalidateQueries({ queryKey: ["service-users", "list"] });
    },
  });
}

export function useUpdateServiceUserStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      const { data } = await apiClient.patch<{ data: ServiceUser }>(`/service-users/${id}`, { status });
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["service-users"] });
    },
  });
}

export function useSetServiceUserActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, active }: { id: number; active: boolean }) => {
      const { data } = await apiClient.patch<{ data: ServiceUser }>(
        `/service-users/${id}/${active ? "reactivate" : "deactivate"}`,
      );
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["service-users"] });
    },
  });
}

/** Permanent — the client and their records are removed, not archived. */
export function useDeleteServiceUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await apiClient.delete(`/service-users/${id}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["service-users"] });
    },
  });
}

export function useServiceUserContacts(serviceUserId: number) {
  return useQuery({
    queryKey: ["service-users", serviceUserId, "contacts"],
    queryFn: async () => {
      const { data } = await apiClient.get<{ data: ServiceUserContact[] }>(
        `/service-users/${serviceUserId}/contacts`,
      );
      return data.data;
    },
    enabled: Boolean(serviceUserId),
  });
}

export interface CreateContactInput {
  type: ServiceUserContactType;
  name: string;
  relationship?: string | null;
  organisation?: string | null;
  phone?: string | null;
  mobile?: string | null;
  email?: string | null;
  address?: string | null;
  notes?: string | null;
  is_emergency_contact?: boolean;
  is_key_holder?: boolean;
  lasting_power_of_attorney?: LastingPowerOfAttorney | null;
}

export function useCreateServiceUserContact(serviceUserId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateContactInput) => {
      const { data } = await apiClient.post<{ data: ServiceUserContact }>(
        `/service-users/${serviceUserId}/contacts`,
        input,
      );
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["service-users", serviceUserId, "contacts"] });
    },
  });
}

export function useUpdateServiceUserContact(serviceUserId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ contactId, input }: { contactId: number; input: CreateContactInput }) => {
      const { data } = await apiClient.patch<{ data: ServiceUserContact }>(
        `/service-users/${serviceUserId}/contacts/${contactId}`,
        input,
      );
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["service-users", serviceUserId, "contacts"] });
    },
  });
}

export function useDeleteServiceUserContact(serviceUserId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (contactId: number) => {
      await apiClient.delete(`/service-users/${serviceUserId}/contacts/${contactId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["service-users", serviceUserId, "contacts"] });
    },
  });
}

export function useGrantPortalAccess(serviceUserId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ contactId, email, password }: { contactId: number; email: string; password: string }) => {
      const { data } = await apiClient.post<{ data: ServiceUserContact }>(
        `/service-users/${serviceUserId}/contacts/${contactId}/grant-portal-access`,
        { email, password },
      );
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["service-users", serviceUserId, "contacts"] });
    },
  });
}

/** Uploads (or replaces) the client's profile photo. */
export function useUploadServiceUserPhoto(serviceUserId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (photo: File) => {
      const form = new FormData();
      form.append("photo", photo);
      const { data } = await apiClient.post<{ data: ServiceUser }>(`/service-users/${serviceUserId}/photo`, form);
      return data.data;
    },
    onSuccess: (serviceUser) => {
      queryClient.setQueryData(["service-users", serviceUserId], serviceUser);
      void queryClient.invalidateQueries({ queryKey: ["service-users", "list"] });
    },
  });
}

export function useRemoveServiceUserPhoto(serviceUserId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await apiClient.delete<{ data: ServiceUser }>(`/service-users/${serviceUserId}/photo`);
      return data.data;
    },
    onSuccess: (serviceUser) => {
      queryClient.setQueryData(["service-users", serviceUserId], serviceUser);
      void queryClient.invalidateQueries({ queryKey: ["service-users", "list"] });
    },
  });
}
