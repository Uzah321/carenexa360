import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../lib/api-client";
import type { Paginated, RouteStop, Visit, VisitPriority } from "../../lib/types";

export interface VisitFilters {
  page?: number;
  per_page?: number;
  carer_id?: number;
  service_user_id?: number;
  date?: string;
  status?: string;
}

export function useVisits(filters: VisitFilters) {
  return useQuery({
    queryKey: ["visits", "list", filters],
    queryFn: async () => {
      const { data } = await apiClient.get<Paginated<Visit>>("/visits", { params: filters });
      return data;
    },
  });
}

export function useVisit(id: number | null) {
  return useQuery({
    queryKey: ["visits", id],
    queryFn: async () => {
      const { data } = await apiClient.get<{ data: Visit }>(`/visits/${id}`);
      return data.data;
    },
    enabled: Boolean(id),
  });
}

/** One client's calls between two dates, for the calendar on their profile. A double-up is one entry. */
export function useClientCalendar(serviceUserId: number, from: string, to: string) {
  return useQuery({
    // Under "visits", so booking, moving or cancelling anywhere refreshes it.
    queryKey: ["visits", "client", serviceUserId, "calendar", from, to],
    queryFn: async () => {
      const { data } = await apiClient.get<{ data: Visit[] }>(`/service-users/${serviceUserId}/visits/calendar`, { params: { from, to } });
      return data.data;
    },
    placeholderData: keepPreviousData,
  });
}

/** One client's visits still to come, or everything before. */
export function useClientVisits(serviceUserId: number, view: "upcoming" | "history", status: string, page: number) {
  return useQuery({
    queryKey: ["visits", "client", serviceUserId, view, status, page],
    queryFn: async () => {
      const { data } = await apiClient.get<Paginated<Visit>>(`/service-users/${serviceUserId}/visits`, {
        params: { view, page, ...(status ? { status } : {}) },
      });
      return data;
    },
    placeholderData: keepPreviousData,
  });
}

export interface CreateVisitInput {
  service_user_id: number;
  carer_id?: number | null;
  /** The type of visit. */
  title?: string | null;
  /** Only when it isn't at the client's home. */
  location?: string | null;
  visit_date: string;
  start_time: string;
  end_time: string;
  care_tasks?: string[];
  medication_tasks?: boolean;
  required_skills?: string[];
  priority?: VisitPriority;
  notes?: string;
  recurrence?: {
    weekdays: number[];
    until: string;
  };
  /** Double-ups: how many carers the call needs. carer_id fills place 1, additional_carer_ids the rest. */
  carers_required?: number;
  additional_carer_ids?: (number | null)[];
  /** Refuse to book a call the client already has at exactly these times. */
  prevent_duplicates?: boolean;
}

interface MutationResult<T> {
  data: T;
  warnings: string[];
}

export function useCreateVisit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateVisitInput) => {
      const { data } = await apiClient.post<MutationResult<Visit | Visit[]>>("/visits", input);
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["visits"] });
    },
  });
}

export interface UpdateVisitInput {
  carer_id?: number | null;
  title?: string | null;
  location?: string | null;
  visit_date?: string;
  start_time?: string;
  end_time?: string;
  care_tasks?: string[];
  completed_care_tasks?: string[];
  medication_tasks?: boolean;
  medication_tasks_completed?: boolean;
  required_skills?: string[];
  priority?: VisitPriority;
  status?: string;
  notes?: string;
}

export function useUpdateVisit(visitId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateVisitInput) => {
      const { data } = await apiClient.patch<{ data: Visit }>(`/visits/${visitId}`, input);
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["visits"] });
    },
  });
}

export interface CancelVisitInput {
  id: number;
  reason: string;
  notes?: string;
  /** "Cancel visit – Charge" vs "Cancel visit – No charge". */
  charge: boolean;
}

/** Cancels the visit (every carer's place, for a double-up) with a reason and charge choice. */
export function useCancelVisit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...input }: CancelVisitInput) => {
      const { data } = await apiClient.post<{ data: Visit }>(`/visits/${id}/cancel`, input);
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["visits"] });
    },
  });
}

/**
 * Every visit from `from` to `to` (inclusive, at most 14 days), unpaginated —
 * the Schedule draws a whole day or week and must never drop the tail of a
 * busy one. The previous range stays on screen while the next one loads.
 */
export function useScheduleVisits(from: string, to: string) {
  return useQuery({
    queryKey: ["visits", "schedule", from, to],
    queryFn: async () => {
      const { data } = await apiClient.get<{ data: Visit[] }>("/visits/schedule", { params: { from, to } });
      return data.data;
    },
    placeholderData: keepPreviousData,
    // Statuses change as carers check in and out through the day.
    refetchInterval: 60_000,
  });
}

export interface RescheduleVisitInput {
  id: number;
  carer_id?: number | null;
  visit_date?: string;
  start_time?: string;
  end_time?: string;
  /** Display only: the new carer's name for the instant on-screen move. Not sent. */
  carer_name?: string | null;
}

/**
 * Moves, resizes or reassigns a visit. The schedule shows the change straight
 * away and puts it back if the server refuses it (a clash, say), rather than
 * the block snapping back to where it was until the refetch lands.
 */
export function useRescheduleVisit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, carer_name: _display, ...input }: RescheduleVisitInput) => {
      const { data } = await apiClient.patch<{ data: Visit }>(`/visits/${id}`, input);
      return data.data;
    },
    onMutate: async ({ id, carer_name, ...patch }) => {
      await queryClient.cancelQueries({ queryKey: ["visits", "schedule"] });
      const snapshots = queryClient.getQueriesData<Visit[]>({ queryKey: ["visits", "schedule"] });
      queryClient.setQueriesData<Visit[]>({ queryKey: ["visits", "schedule"] }, (old) =>
        old?.map((visit) =>
          visit.id === id
            ? {
                ...visit,
                ...patch,
                ...("carer_id" in patch ? { carer_name: patch.carer_id ? (carer_name ?? visit.carer_name) : null } : {}),
              }
            : visit,
        ),
      );
      return { snapshots };
    },
    onError: (_error, _input, context) => {
      context?.snapshots.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["visits"] });
    },
  });
}

/**
 * Where the carer is, if the phone could tell. Outside the client's zone (or
 * with no location) a carer adds the office's override code; office staff
 * recording it for a carer give a reason instead.
 */
export interface CheckInInput {
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  override_code?: string;
  override_reason?: string;
}

export interface IssuedOverrideCode {
  code: string;
  expires_at: string;
  reason: string;
}

/** Office only: a one-visit code for a carer who is at the home but can't check in or out. */
export function useIssueOverrideCode(visitId: number) {
  return useMutation({
    mutationFn: async (reason: string) => {
      const { data } = await apiClient.post<{ data: IssuedOverrideCode }>(`/visits/${visitId}/override-codes`, { reason });
      return data.data;
    },
  });
}

export function useCheckIn(visitId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CheckInInput) => {
      const { data } = await apiClient.post<{ data: Visit }>(`/visits/${visitId}/check-in`, input);
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["visits"] });
    },
  });
}

export function useCheckOut(visitId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CheckInInput) => {
      const { data } = await apiClient.post<{ data: Visit }>(`/visits/${visitId}/check-out`, input);
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["visits"] });
    },
  });
}

export function useRoute(carerId: number | null, date: string) {
  return useQuery({
    queryKey: ["visits", "route", carerId, date],
    queryFn: async () => {
      const { data } = await apiClient.get<{
        data: Visit[];
        stops: RouteStop[];
        /** Road-following path through the stops, in order — null if OSRM couldn't route it. */
        route: { latitude: number; longitude: number }[] | null;
      }>("/visits/route", {
        params: { carer_id: carerId, date },
      });
      return data;
    },
    enabled: Boolean(carerId && date),
  });
}
