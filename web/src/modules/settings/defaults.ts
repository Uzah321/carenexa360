// Mirrors App\Modules\Organization\Support\TenantSettings::DEFAULTS — the
// API always sends saved values over these, so the web only falls back to
// them before a user (and their organisation) has loaded.

export const REFERENCE_LISTS = [
  "care_tasks",
  "skills",
  "job_titles",
  "staff_document_categories",
  "client_document_categories",
  "medication_routes",
  "medication_forms",
  "equipment",
  "medical_conditions",
  "disabilities",
  "allergens",
  "vaccines",
  "visit_types",
  "cancellation_reasons",
] as const;
export type ReferenceList = (typeof REFERENCE_LISTS)[number];

export interface CarePathwaySettings {
  assessment_within_days: number;
  care_plan_within_days: number;
  first_review_within_weeks: number;
  review_interval_months: number;
  risk_review_interval_months: number;
}

export interface EffectiveTenantSettings {
  geofence_radius_meters: number;
  late_arrival_minutes: number;
  short_visit_percent: number;
  gps_accuracy_max_meters: number;
  cancellation_charge_percent: number;
  /** "HH:MM" — when each part of the day starts, for the schedule's colours. */
  visit_band_lunch_from: string;
  visit_band_tea_from: string;
  visit_band_evening_from: string;
  overtime_weekly_hours: number;
  mileage_rate_per_mile: number;
  training_expiry_warning_days: number;
  medication_window_minutes: number;
  stock_reorder_days: number;
  complaint_response_days: number;
  session_timeout_minutes: number | null;
  care_pathway: CarePathwaySettings;
  reference_data: Record<ReferenceList, string[]>;
}

export const DEFAULT_SETTINGS: EffectiveTenantSettings = {
  geofence_radius_meters: 100,
  late_arrival_minutes: 10,
  short_visit_percent: 75,
  gps_accuracy_max_meters: 100,
  cancellation_charge_percent: 100,
  visit_band_lunch_from: "11:00",
  visit_band_tea_from: "15:00",
  visit_band_evening_from: "18:00",
  overtime_weekly_hours: 40,
  mileage_rate_per_mile: 0.45,
  training_expiry_warning_days: 30,
  medication_window_minutes: 60,
  stock_reorder_days: 7,
  complaint_response_days: 28,
  session_timeout_minutes: null,
  care_pathway: {
    assessment_within_days: 3,
    care_plan_within_days: 7,
    first_review_within_weeks: 6,
    review_interval_months: 6,
    risk_review_interval_months: 3,
  },
  reference_data: {
    care_tasks: [
      "Personal care", "Morning wash", "Bathing/showering", "Dressing", "Continence care", "Meal preparation",
      "Medication prompt", "Medication administration", "Mobility support", "Companionship",
      "Light housekeeping", "Shopping", "Wound care", "Clinical observations",
    ],
    skills: [
      "Personal Care", "Medication Administration", "Manual Handling", "Dementia Care", "Wound Care",
      "Catheter Care", "PEG Feeding", "Diabetes Care", "End of Life Care", "Clinical Observations",
    ],
    job_titles: ["Carer", "Senior Carer", "Nurse", "Care Coordinator", "Care Manager", "Branch Manager"],
    staff_document_categories: ["DBS check", "Right to work", "Contract", "ID", "References", "Training certificate"],
    client_document_categories: ["Hospital Record", "Consent form", "Signed care plan", "Assessment", "DNACPR / ReSPECT", "Correspondence"],
    medication_routes: ["Oral", "Topical", "Inhaled", "Transdermal patch", "Subcutaneous injection", "Eye drops", "Ear drops", "Nasal", "Rectal", "PEG"],
    medication_forms: ["Tablet", "Capsule", "Liquid", "Cream", "Ointment", "Inhaler", "Patch", "Drops", "Injection"],
    equipment: ["Walking frame", "Walking stick", "Wheelchair", "Hoist", "Slide sheet", "Commode", "Shower chair", "Pressure-relieving mattress", "Gait belt"],
    medical_conditions: [
      "Type 2 diabetes", "Type 1 diabetes", "Hypertension", "Atrial fibrillation", "Heart failure", "Coronary heart disease",
      "Stroke", "Transient ischaemic attack (TIA)", "COPD", "Asthma", "Alzheimer's disease", "Vascular dementia",
      "Parkinson's disease", "Multiple sclerosis", "Epilepsy", "Osteoarthritis", "Rheumatoid arthritis", "Osteoporosis",
      "Chronic kidney disease", "Hypothyroidism", "Cancer", "Depression", "Anxiety", "Bipolar disorder", "Schizophrenia",
    ],
    disabilities: [
      "Physical disability", "Reduced mobility", "Wheelchair user", "Amputation", "Paralysis", "Hearing impairment",
      "Deaf", "Visual impairment", "Blind", "Speech impairment", "Learning disability", "Autism", "ADHD",
      "Cognitive impairment", "Acquired brain injury", "Cerebral palsy", "Spinal cord injury",
    ],
    visit_types: [
      "Personal care", "Medication", "Meal preparation", "Welfare check", "Companionship", "Domestic support",
      "Shopping", "Waking night", "Sleep-in", "Respite", "Nursing or clinical care", "Appointment escort",
      "Assessment", "Care review",
    ],
    allergens: [
      "Penicillin", "Amoxicillin", "Aspirin", "Ibuprofen", "Codeine", "Morphine", "Trimethoprim", "Sulfonamides",
      "Latex", "Sticking plasters", "Chlorhexidine", "Peanuts", "Tree nuts", "Shellfish", "Eggs", "Milk", "Wheat",
      "Bee and wasp stings", "Pollen", "House dust mite", "Animal dander",
    ],
    vaccines: [
      "Influenza (annual)", "COVID-19", "Pneumococcal", "Shingles", "RSV", "Tetanus, diphtheria and polio", "Hepatitis B",
    ],
    cancellation_reasons: [
      "Unable to gain entry", "Service user away from home", "Client refused visit", "Forgot to log in or out",
      "Office notified", "No reply", "Planned absence", "Cancellation – informal carer without correct notice",
      "Cancellation – with correct notice", "Cancellation – without correct notice", "Delivered",
      "Door-stop refusal", "Emergency hospital admission", "Missed visit – no service provided", "Reablement",
      "Respite", "Scheduled hospital admission", "Unplanned / emergency care", "Other",
    ],
  },
};

export const REFERENCE_LIST_LABELS: Record<ReferenceList, { label: string; usedFor: string }> = {
  care_tasks: { label: "Care tasks", usedFor: "Offered when booking and editing visits." },
  skills: { label: "Staff skills", usedFor: "Offered on staff profiles and a visit's required skills." },
  job_titles: { label: "Job titles", usedFor: "Offered on staff profiles." },
  staff_document_categories: { label: "Staff document categories", usedFor: "Offered when uploading staff documents. Include a DBS category for the background-check report." },
  client_document_categories: { label: "Client document categories", usedFor: "Offered when uploading a client's documents." },
  medication_routes: { label: "Medication routes", usedFor: "Offered when adding a medication." },
  medication_forms: { label: "Medication forms", usedFor: "Offered when adding a medication." },
  equipment: { label: "Equipment", usedFor: "Offered on care plan sections." },
  medical_conditions: { label: "Medical conditions", usedFor: "Offered when recording conditions, mental health and family history." },
  disabilities: { label: "Disabilities", usedFor: "Offered when recording a client's disabilities and impairments." },
  visit_types: { label: "Visit types", usedFor: "Offered when booking a visit, and shown on the Schedule and the client's calendar." },
  allergens: { label: "Allergens", usedFor: "Offered when recording a client's allergies." },
  vaccines: { label: "Vaccines", usedFor: "Kept with existing immunisation records. No longer offered anywhere." },
  cancellation_reasons: { label: "Cancellation reasons", usedFor: "Offered when cancelling a visit, and shown on the Cancelled Visits and Visit Detail Period reports." },
};
