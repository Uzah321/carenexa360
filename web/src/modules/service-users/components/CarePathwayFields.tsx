import { FormField, Textarea } from "../../../design-system";
import { CARE_PATHWAY_FIELDS, type CarePathwayValues } from "../carePathway";

/** The five mandatory parts of the Care Pathway, wherever they're filled in. */
export function CarePathwayFields<T extends CarePathwayValues>({
  idPrefix,
  value,
  onChange,
  errors,
}: {
  idPrefix: string;
  value: T;
  onChange: (value: T) => void;
  errors: Record<string, string>;
}) {
  return CARE_PATHWAY_FIELDS.map(({ field, label, placeholder }) => {
    // The only thing that can be wrong is being blank, so it clears on typing.
    const error = value[field].trim() ? undefined : errors[field];
    return (
      <FormField key={field} label={label} htmlFor={`${idPrefix}-${field}`} required error={error}>
        <Textarea
          id={`${idPrefix}-${field}`}
          rows={2}
          aria-required
          aria-invalid={Boolean(error)}
          className={error ? "border-coral" : ""}
          placeholder={placeholder}
          value={value[field]}
          onChange={(e) => onChange({ ...value, [field]: e.target.value })}
        />
      </FormField>
    );
  });
}
