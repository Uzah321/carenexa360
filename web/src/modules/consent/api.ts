import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../lib/api-client";

export const CONSENT_TYPE_LABELS = {
  care_and_support: "Care and support",
  personal_care: "Personal care",
  medication: "Medication",
  information_sharing: "Sharing information",
  photographs: "Photographs",
  key_safe_and_entry: "Key safe and entry to the home",
  finances: "Finances",
  other: "Other",
} as const;

export const CONSENT_DECISION_LABELS = {
  given: "Consent given",
  refused: "Refused",
  withdrawn: "Withdrawn",
  best_interests: "Best-interests decision",
} as const;

export const CONSENT_GIVEN_BY_LABELS = {
  client: "The client",
  lpa_attorney: "Attorney (lasting power of attorney)",
  court_deputy: "Court of Protection deputy",
  best_interests_decision_maker: "Best-interests decision maker",
  other: "Someone else",
} as const;

export type ConsentType = keyof typeof CONSENT_TYPE_LABELS;
export type ConsentDecision = keyof typeof CONSENT_DECISION_LABELS;
export type ConsentGivenBy = keyof typeof CONSENT_GIVEN_BY_LABELS;

export interface ConsentRecord {
  id: number;
  service_user_id: number;
  consent_type: ConsentType;
  description: string | null;
  decision: ConsentDecision;
  given_by: ConsentGivenBy;
  given_by_name: string | null;
  decision_date: string;
  review_date: string | null;
  notes: string | null;
  recorded_by: number | null;
  recorded_by_name?: string | null;
  created_at: string;
}

export type ConsentRecordInput = Omit<ConsentRecord, "id" | "service_user_id" | "recorded_by" | "recorded_by_name" | "created_at">;

/** Stage 2 of the Mental Capacity Act test, in the Act's order. */
export const FUNCTIONAL_TEST = [
  { key: "understands", question: "Can they understand the information relevant to the decision?" },
  { key: "retains", question: "Can they retain that information long enough to make the decision?" },
  { key: "weighs", question: "Can they use or weigh up that information as part of deciding?" },
  { key: "communicates", question: "Can they communicate their decision, by any means?" },
] as const;

export type FunctionalAbility = (typeof FUNCTIONAL_TEST)[number]["key"];

export interface McaAssessment {
  id: number;
  service_user_id: number;
  decision: string;
  assessed_on: string;
  assessor_name: string;
  impairment: boolean;
  impairment_details: string | null;
  understands: boolean | null;
  retains: boolean | null;
  weighs: boolean | null;
  communicates: boolean | null;
  support_given: string | null;
  outcome: "has_capacity" | "lacks_capacity";
  best_interests_decision: string | null;
  people_consulted: string | null;
  review_date: string | null;
  notes: string | null;
  recorded_by: number | null;
  recorded_by_name?: string | null;
  created_at: string;
}

export type McaAssessmentInput = Omit<McaAssessment, "id" | "service_user_id" | "outcome" | "recorded_by" | "recorded_by_name" | "created_at">;

/** The Act presumes capacity; mirrors MentalCapacityAssessment::outcomeFor() on the API. */
export function mcaOutcome(answers: Pick<McaAssessment, "impairment" | FunctionalAbility>): McaAssessment["outcome"] {
  if (!answers.impairment) return "has_capacity";
  return FUNCTIONAL_TEST.some(({ key }) => answers[key] === false) ? "lacks_capacity" : "has_capacity";
}

function useRecords<T>(serviceUserId: number, path: string) {
  return useQuery({
    queryKey: ["service-users", serviceUserId, path],
    queryFn: async () => {
      const { data } = await apiClient.get<{ data: T[] }>(`/service-users/${serviceUserId}/${path}`);
      return data.data;
    },
    enabled: Boolean(serviceUserId),
  });
}

function useSave<TInput, T>(serviceUserId: number, path: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: number | null; input: TInput }) => {
      const { data } = id
        ? await apiClient.patch<{ data: T }>(`/${path}/${id}`, input)
        : await apiClient.post<{ data: T }>(`/service-users/${serviceUserId}/${path}`, input);
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["service-users", serviceUserId, path] });
    },
  });
}

function useRemove(serviceUserId: number, path: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await apiClient.delete(`/${path}/${id}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["service-users", serviceUserId, path] });
    },
  });
}

export const useConsentRecords = (serviceUserId: number) => useRecords<ConsentRecord>(serviceUserId, "consent-records");
export const useSaveConsentRecord = (serviceUserId: number) => useSave<ConsentRecordInput, ConsentRecord>(serviceUserId, "consent-records");
export const useRemoveConsentRecord = (serviceUserId: number) => useRemove(serviceUserId, "consent-records");

export const useMcaAssessments = (serviceUserId: number) => useRecords<McaAssessment>(serviceUserId, "mca-assessments");
export const useSaveMcaAssessment = (serviceUserId: number) => useSave<McaAssessmentInput, McaAssessment>(serviceUserId, "mca-assessments");
export const useRemoveMcaAssessment = (serviceUserId: number) => useRemove(serviceUserId, "mca-assessments");
