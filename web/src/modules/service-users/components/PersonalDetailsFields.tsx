import type { ChangeEvent } from "react";
import { FormField, Input, SelectWithOther } from "../../../design-system";
import { todayIso } from "../../../lib/dates";
import {
  ETHNICITY_OPTIONS,
  FUNDING_SOURCE_OPTIONS,
  GENDER_OPTIONS,
  INTERPRETER_OPTIONS,
  LANGUAGE_OPTIONS,
  LIVING_ARRANGEMENT_OPTIONS,
  PRONOUN_OPTIONS,
  RELIGION_OPTIONS,
} from "../options";
import type { PersonalDetails } from "../personalDetails";

export function PersonalDetailsFields<T extends PersonalDetails>({
  idPrefix,
  value,
  onChange,
  errors = {},
}: {
  idPrefix: string;
  value: T;
  onChange: (value: T) => void;
  errors?: Record<string, string>;
}) {
  const set = (field: keyof PersonalDetails) => (text: string) => onChange({ ...value, [field]: text });
  const typed = (field: keyof PersonalDetails) => ({
    id: `${idPrefix}-${field}`,
    value: value[field],
    onChange: (e: ChangeEvent<HTMLInputElement>) => set(field)(e.target.value),
  });
  const chosen = (field: keyof PersonalDetails) => ({ id: `${idPrefix}-${field}`, value: value[field], onChange: set(field) });
  const label = (field: keyof PersonalDetails, text: string) => ({ label: text, htmlFor: `${idPrefix}-${field}`, error: errors[field] });

  return (
    <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
      <FormField {...label("first_name", "First name")} required>
        <Input {...typed("first_name")} required maxLength={255} />
      </FormField>
      <FormField {...label("last_name", "Last name")} required>
        <Input {...typed("last_name")} required maxLength={255} />
      </FormField>
      <FormField {...label("preferred_name", "Preferred name")}>
        <Input {...typed("preferred_name")} maxLength={255} />
      </FormField>
      <FormField {...label("date_of_birth", "Date of birth")}>
        <Input {...typed("date_of_birth")} type="date" max={todayIso()} />
      </FormField>
      <FormField {...label("gender", "Gender")}>
        <SelectWithOther {...chosen("gender")} options={GENDER_OPTIONS} maxLength={50} />
      </FormField>
      <FormField {...label("pronouns", "Pronouns")}>
        <SelectWithOther {...chosen("pronouns")} options={PRONOUN_OPTIONS} maxLength={50} />
      </FormField>
      <FormField {...label("nhs_number", "NHS number")}>
        <Input {...typed("nhs_number")} placeholder="e.g. 462 423 5614" maxLength={20} />
      </FormField>
      <FormField {...label("ethnicity", "Ethnicity")}>
        <SelectWithOther {...chosen("ethnicity")} options={ETHNICITY_OPTIONS} maxLength={100} />
      </FormField>
      <FormField {...label("religious_background", "Religion")}>
        <SelectWithOther {...chosen("religious_background")} options={RELIGION_OPTIONS} />
      </FormField>
      <FormField {...label("language", "Language")}>
        <SelectWithOther {...chosen("language")} options={LANGUAGE_OPTIONS} maxLength={50} otherPlaceholder="Which language?" />
      </FormField>
      <FormField {...label("interpreter_needs", "Interpreter requirements")}>
        <SelectWithOther {...chosen("interpreter_needs")} options={INTERPRETER_OPTIONS} />
      </FormField>
      <FormField {...label("living_arrangements", "Living arrangements")}>
        <SelectWithOther {...chosen("living_arrangements")} options={LIVING_ARRANGEMENT_OPTIONS} maxLength={2000} otherPlaceholder="Describe their living arrangements" />
      </FormField>
      <FormField {...label("funding_source", "Funding source")}>
        <SelectWithOther {...chosen("funding_source")} options={FUNDING_SOURCE_OPTIONS} />
      </FormField>
      <FormField {...label("phone", "Phone")}>
        <Input {...typed("phone")} type="tel" maxLength={50} />
      </FormField>
      <FormField {...label("email", "Email")}>
        <Input {...typed("email")} type="email" maxLength={255} />
      </FormField>
    </div>
  );
}
