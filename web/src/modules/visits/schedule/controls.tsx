import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { TOOLBAR_BUTTON } from "./styles";

/** A toolbar button that opens a small panel underneath it. */
export function Popover({
  label,
  icon,
  badge,
  align = "left",
  width = "w-64",
  active = false,
  children,
}: {
  label: ReactNode;
  icon?: ReactNode;
  badge?: ReactNode;
  align?: "left" | "right";
  width?: string;
  /** Shows the button as "on" — a filter is applied, say. */
  active?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setIsOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className={`${TOOLBAR_BUTTON} ${active ? "border-teal/60 bg-tealtint/60 text-teal" : ""}`}
      >
        {icon}
        {label}
        {badge}
        <ChevronDown className="h-3.5 w-3.5 text-inksoft" aria-hidden />
      </button>
      {isOpen && (
        <div
          role="dialog"
          className={`animate-fade-in absolute top-full z-40 mt-1 max-h-[70vh] overflow-y-auto rounded-xl border border-line bg-white p-2 shadow-lg ${width} ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {children(() => setIsOpen(false))}
        </div>
      )}
    </div>
  );
}

/** A pill switch between two or three options. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex h-9 shrink-0 rounded-full border border-line bg-paper p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`whitespace-nowrap rounded-full px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal ${
            value === option.value ? "bg-white text-ink shadow-sm" : "text-inksoft hover:text-ink"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** A heading inside a popover panel. */
export function PanelHeading({ children }: { children: ReactNode }) {
  return <p className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-inksoft first:pt-1">{children}</p>;
}

/** Pick-one list inside a popover panel. */
export function OptionList<T extends string | number | null>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: ReactNode; hint?: ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" className="flex flex-col">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors duration-150 hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal ${
              selected ? "font-medium text-ink" : "text-inksoft"
            }`}
          >
            <Check className={`h-3.5 w-3.5 shrink-0 ${selected ? "text-teal" : "invisible"}`} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{option.label}</span>
            {option.hint && <span className="shrink-0 text-xs text-inksoft">{option.hint}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** An on/off row inside a popover panel. */
export function ToggleRow({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm text-ink hover:bg-paper">
      <span>{children}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[var(--teal)]"
      />
    </label>
  );
}
