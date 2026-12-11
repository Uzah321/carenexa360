import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../lib/api-client";
import type {
  Medication,
  MedicationAdministration,
  MedicationAdministrationStatus,
  MedicationNotGivenReason,
} from "../../lib/types";

export function useMedications(serviceUserId: number) {
  return useQuery({
    queryKey: ["service-users", serviceUserId, "medications"],
    queryFn: async () => {
      const { data } = await apiClient.get<{ data: Medication[] }>(
        `/service-users/${serviceUserId}/medications`,
      );
      return data.data;
    },
    enabled: Boolean(serviceUserId),
  });
}

export interface CreateMedicationInput {
  name: string;
  /** Set when the medicine was picked from the NHS dm+d list. */
  dmd_code?: string | null;
  strength?: string;
  form?: string;
  dose: string;
  route: string;
  frequency: string;
  schedule?: string[];
  start_date: string;
  end_date?: string;
  prescriber?: string;
  pharmacy?: string;
  instructions?: string;
  is_prn?: boolean;
  prn_instructions?: string;
  is_controlled_drug?: boolean;
  stock_on_hand?: number | null;
  reorder_level?: number | null;
  units_per_dose?: number;
}

export function useCreateMedication(serviceUserId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateMedicationInput) => {
      const { data } = await apiClient.post<{ data: Medication }>(
        `/service-users/${serviceUserId}/medications`,
        input,
      );
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["service-users", serviceUserId, "medications"] });
    },
  });
}

export interface UpdateMedicationInput {
  dose?: string;
  frequency?: string;
  schedule?: string[];
  end_date?: string | null;
  instructions?: string | null;
  status?: "active" | "discontinued";
  stock_on_hand?: number | null;
  reorder_level?: number | null;
  units_per_dose?: number;
}

export function useUpdateMedication(serviceUserId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...input }: UpdateMedicationInput & { id: number }) => {
      const { data } = await apiClient.patch<{ data: Medication }>(`/medications/${id}`, input);
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["service-users", serviceUserId, "medications"] });
    },
  });
}

export function useArchiveMedication(serviceUserId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, archived }: { id: number; archived: boolean }) => {
      const { data } = await apiClient.patch<{ data: Medication }>(`/medications/${id}/archive`, { archived });
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["service-users", serviceUserId, "medications"] });
    },
  });
}

export function useMedicationAdministrations(medicationId: number | null) {
  return useQuery({
    queryKey: ["medications", medicationId, "administrations"],
    queryFn: async () => {
      const { data } = await apiClient.get<{ data: MedicationAdministration[] }>(
        `/medications/${medicationId}/administrations`,
      );
      return data.data;
    },
    enabled: Boolean(medicationId),
  });
}

export interface RecordAdministrationInput {
  status: MedicationAdministrationStatus;
  scheduled_time?: string | null;
  not_given_reason?: MedicationNotGivenReason | null;
  stock_checked?: boolean;
  administered_at?: string;
  witness_id?: number | null;
  notes?: string;
}

export function useRecordAdministration(medicationId: number | null, serviceUserId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: RecordAdministrationInput) => {
      const { data } = await apiClient.post<{ data: MedicationAdministration }>(
        `/medications/${medicationId}/administrations`,
        input,
      );
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["medications", medicationId, "administrations"] });
      void queryClient.invalidateQueries({ queryKey: ["service-users", serviceUserId, "medication-events"] });
      // The medication list carries today's records, which drive the round.
      void queryClient.invalidateQueries({ queryKey: ["service-users", serviceUserId, "medications"] });
    },
  });
}

export type MedicationEventStatus =
  | MedicationAdministrationStatus
  | "due"
  | "overdue"
  | "upcoming"
  | "not_recorded";

export interface MedicationEvent {
  key: string;
  time: string;
  /** False for a PRN dose, or one recorded outside the schedule. */
  scheduled: boolean;
  medication: {
    id: number;
    name: string;
    strength: string | null;
    dose: string;
    route: string;
    is_prn: boolean;
    is_controlled_drug: boolean;
  };
  status: MedicationEventStatus;
  not_given_reason: MedicationNotGivenReason | null;
  administration_id: number | null;
  recorded_at: string | null;
  recorded_by: string | null;
  witness: string | null;
  stock_checked: boolean;
  notes: string | null;
}

export interface MedicationDay {
  date: string;
  events: MedicationEvent[];
  summary: { given: number; not_given: number; missed: number; outstanding: number; upcoming: number };
}

/** One day of the client's eMAR: every scheduled dose and what was recorded for it. */
export function useMedicationEvents(serviceUserId: number, date: string) {
  return useQuery({
    queryKey: ["service-users", serviceUserId, "medication-events", date],
    queryFn: async () => {
      const { data } = await apiClient.get<MedicationDay>(`/service-users/${serviceUserId}/medication-events`, { params: { date } });
      return data;
    },
    enabled: Boolean(serviceUserId && date),
  });
}

export interface DmdProduct {
  dmd_id: string;
  type: "vmp" | "amp";
  name: string;
  description: string | null;
}

/** The NHS dm+d lookup; `available` is false until dm+d has been imported. */
export function useMedicineSearch(term: string) {
  const query = term.trim();
  return useQuery({
    queryKey: ["medicines", "search", query],
    queryFn: async () => {
      const { data } = await apiClient.get<{ available: boolean; data: DmdProduct[] }>("/medicines/search", { params: { q: query } });
      return data;
    },
    staleTime: 5 * 60 * 1000,
  });
}
