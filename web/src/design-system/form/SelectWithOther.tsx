import { useState } from "react";
import { Input } from "./Input";
import { Select } from "./Select";

export interface OptionGroup {
  group: string;
  options: readonly string[];
}

interface SelectWithOtherProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** Plain choices, or choices under headings. */
  options: readonly string[] | readonly OptionGroup[];
  /** What the blank choice says. */
  placeholder?: string;
  /** Asks for the details once "Other" is chosen. */
  otherPlaceholder?: string;
  required?: boolean;
  maxLength?: number;
  className?: string;
}

const OTHER = "__other__";

function isGrouped(options: SelectWithOtherProps["options"]): options is readonly OptionGroup[] {
  return typeof options[0] === "object";
}

/**
 * A dropdown that ends in "Other", which opens a box for the details.
 *
 * What's typed there is stored as the value itself, so anything recorded
 * before the field was a dropdown still shows: it opens as "Other" with the
 * original wording, unless it matches one of the choices.
 */
export function SelectWithOther({
  id,
  value,
  onChange,
  options,
  placeholder = "Select…",
  otherPlaceholder = "Please give details",
  required,
  maxLength = 255,
  className,
}: SelectWithOtherProps) {
  const [choseOther, setChoseOther] = useState(false);

  const all: readonly string[] = isGrouped(options) ? options.flatMap((group) => group.options) : options;
  const match = all.find((option) => option.toLowerCase() === value.trim().toLowerCase());
  const isOther = choseOther || (value !== "" && !match);

  const option = (text: string) => (
    <option key={text} value={text}>
      {text}
    </option>
  );

  return (
    <div className={className}>
      <Select
        id={id}
        required={required}
        value={isOther ? OTHER : (match ?? "")}
        onChange={(e) => {
          const next = e.target.value;
          setChoseOther(next === OTHER);
          onChange(next === OTHER ? "" : next);
        }}
      >
        <option value="">{placeholder}</option>
        {isGrouped(options)
          ? options.map((group) => (
              <optgroup key={group.group} label={group.group}>
                {group.options.map(option)}
              </optgroup>
            ))
          : options.map(option)}
        <option value={OTHER}>Other (please specify)</option>
      </Select>
      {isOther && (
        <Input
          id={`${id}-other`}
          className="mt-2"
          required
          autoFocus={choseOther}
          maxLength={maxLength}
          placeholder={otherPlaceholder}
          aria-label={otherPlaceholder}
          value={value}
          onChange={(e) => {
            setChoseOther(true);
            onChange(e.target.value);
          }}
        />
      )}
    </div>
  );
}
