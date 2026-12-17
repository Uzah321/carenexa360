import type { OptionGroup } from "../../design-system";

/**
 * The dropdown choices on a client's record. Every list also offers "Other"
 * with a box for the details (SelectWithOther), so none of these limit what
 * can be recorded; the API accepts any text.
 */

/** The 2021 Census groups for England and Wales, the ones the NHS and councils ask for. */
export const ETHNICITY_OPTIONS: readonly OptionGroup[] = [
  {
    group: "White",
    options: [
      "White: English, Welsh, Scottish, Northern Irish or British",
      "White: Irish",
      "White: Gypsy or Irish Traveller",
      "White: Roma",
      "Any other White background",
    ],
  },
  {
    group: "Mixed or multiple ethnic groups",
    options: [
      "Mixed: White and Black Caribbean",
      "Mixed: White and Black African",
      "Mixed: White and Asian",
      "Any other mixed or multiple ethnic background",
    ],
  },
  {
    group: "Asian or Asian British",
    options: ["Asian: Indian", "Asian: Pakistani", "Asian: Bangladeshi", "Asian: Chinese", "Any other Asian background"],
  },
  {
    group: "Black, Black British, Caribbean or African",
    options: ["Black: African", "Black: Caribbean", "Any other Black, Black British, Caribbean or African background"],
  },
  { group: "Other ethnic group", options: ["Arab"] },
  { group: "Not stated", options: ["Prefer not to say", "Not known"] },
];

export const RELIGION_OPTIONS = [
  "No religion",
  "Christian",
  "Church of England",
  "Roman Catholic",
  "Methodist",
  "Pentecostal",
  "Jehovah's Witness",
  "Buddhist",
  "Hindu",
  "Jewish",
  "Muslim",
  "Sikh",
  "Humanist",
  "Spiritual",
  "Prefer not to say",
] as const;

export const GENDER_OPTIONS = ["Female", "Male", "Non-binary", "Transgender woman", "Transgender man", "Prefer not to say"] as const;

export const PRONOUN_OPTIONS = ["She/Her", "He/Him", "They/Them", "She/They", "He/They", "Prefer not to say"] as const;

/** English, then the other languages most often spoken at home in the UK, A to Z. */
export const LANGUAGE_OPTIONS: readonly OptionGroup[] = [
  { group: "Most common", options: ["English", "Welsh", "British Sign Language (BSL)"] },
  {
    group: "Other languages",
    options: [
      "Arabic", "Bengali", "Cantonese", "Farsi (Persian)", "French", "German", "Greek", "Gujarati", "Hindi", "Hungarian",
      "Italian", "Kurdish", "Lithuanian", "Mandarin", "Ndebele", "Polish", "Portuguese", "Punjabi", "Romanian", "Russian",
      "Scottish Gaelic", "Shona", "Somali", "Spanish", "Tamil", "Turkish", "Ukrainian", "Urdu", "Vietnamese", "Yoruba",
    ],
  },
];

export const INTERPRETER_OPTIONS = [
  "None",
  "Spoken language interpreter",
  "BSL interpreter",
  "Deafblind interpreter",
  "Lip-speaker",
  "Family member interprets",
] as const;

/** In the client's own voice, as their printed profile reads. */
export const LIVING_ARRANGEMENT_OPTIONS = [
  "I live alone",
  "I live with my partner or spouse",
  "I live with family",
  "I live with friends or housemates",
  "I live with a live-in carer",
  "I live in sheltered housing",
  "I live in extra care housing",
  "I live in supported living",
  "I live in a residential care home",
  "I live in a nursing home",
  "I live in temporary accommodation",
] as const;

export const FUNDING_SOURCE_OPTIONS = [
  "Local authority",
  "NHS Continuing Healthcare",
  "NHS-funded nursing care",
  "Joint NHS and local authority",
  "Direct payment",
  "Personal health budget",
  "Self-funded",
  "Insurance",
  "Charity",
] as const;

/** Against the UK Chief Medical Officers' guideline of 14 units a week. */
export const ALCOHOL_OPTIONS = [
  "Doesn't drink alcohol",
  "Occasional drinker",
  "Up to 14 units a week",
  "More than 14 units a week",
  "Formerly alcohol dependent",
  "Not known",
] as const;
