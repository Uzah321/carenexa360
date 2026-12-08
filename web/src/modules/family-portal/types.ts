import type {
  CareDocument,
  HomeCarePlan,
  COMPLAINT_CATEGORIES,
  ComplaintStatus,
  MedicationAdministrationStatus,
  MedicationNotGivenReason,
  ObservationType,
  VisitStatus,
} from "../../lib/types";

// The shapes FamilyPortalController returns: family-safe cut-downs of the
// staff resources, so none of these carry staff-only fields.

export interface FamilyServiceUser {
  id: number;
  first_name: string;
  last_name: string;
  preferred_name: string | null;
  date_of_birth: string | null;
  address: string | null;
  language: string | null;
  status: string;
  resuscitation_status: string | null;
  no_known_allergies: boolean;
  communication_needs: string | null;
  dietary_needs: string | null;
  mobility_notes: string | null;
  preferred_routines: string | null;
  cultural_preferences: string | null;
  religious_requirements: string | null;
}

export interface FamilyVisit {
  id: number;
  visit_date: string;
  start_time: string | null;
  end_time: string | null;
  status: VisitStatus;
  carer_names: string[];
  carers_required: number;
  arrived_at: string | null;
  left_at: string | null;
  care_tasks: string[];
  completed_care_tasks: string[];
  medication_tasks: boolean;
  medication_tasks_completed: boolean;
  cancellation_reason: string | null;
}

export interface FamilyCarePlan {
  id: number;
  version: number;
  effective_from: string | null;
  /** The narrative plan, without the cognitive-impairment assessment. */
  home_care_plan: Pick<HomeCarePlan, "about_me" | "desired_outcomes" | "goals_and_outcomes" | "needs" | "summaries"> | null;
  sections: {
    id: number;
    area: string;
    identified_need: string | null;
    goal: string | null;
    intervention: string | null;
    frequency: string | null;
    review_date: string | null;
    status: string | null;
  }[];
}

export interface FamilyHealth {
  allergies: { id: number; name: string; severity: string | null; reaction: string | null }[];
  conditions: { id: number; name: string; category: string; status: string | null }[];
  immunisations: { id: number; name: string; date: string | null }[];
}

export interface FamilyMedication {
  id: number;
  name: string;
  strength: string | null;
  form: string | null;
  dose: string | null;
  route: string | null;
  frequency: string | null;
  schedule: string[];
  instructions: string | null;
  is_prn: boolean;
  prn_instructions: string | null;
  prescriber: string | null;
  pharmacy: string | null;
}

export interface FamilyMedicationRecord {
  id: number;
  medication_name: string;
  scheduled_time: string | null;
  status: MedicationAdministrationStatus;
  not_given_reason: MedicationNotGivenReason | null;
  recorded_at: string;
}

export interface FamilyObservation {
  id: number;
  type: ObservationType;
  value: Record<string, number | string | boolean>;
  unit: string | null;
  recorded_at: string;
}

export interface FamilyIncident {
  id: number;
  type: string;
  severity: string;
  description: string;
  status: string;
  created_at: string;
}

export type ConcernCategory = (typeof COMPLAINT_CATEGORIES)[number];

export interface FamilyConcern {
  id: number;
  received_date: string;
  category: ConcernCategory;
  description: string;
  status: ComplaintStatus;
  outcome: string | null;
  resolved_date: string | null;
}

export interface FamilyPortalDetail {
  service_user: FamilyServiceUser;
  organisation: { name: string | null };
  care_team: { care_manager: string | null; carers: string[] };
  care_plan: FamilyCarePlan | null;
  upcoming_visits: FamilyVisit[];
  recent_visits: FamilyVisit[];
  health: FamilyHealth;
  medications: FamilyMedication[];
  medication_records: FamilyMedicationRecord[];
  observations: FamilyObservation[];
  documents: CareDocument[];
  incidents: FamilyIncident[];
  concerns: FamilyConcern[];
}
