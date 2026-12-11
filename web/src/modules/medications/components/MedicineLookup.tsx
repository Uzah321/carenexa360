import { useEffect, useRef, useState } from "react";
import { Input } from "../../../design-system";
import { useMedicineSearch, type DmdProduct } from "../api";

/**
 * The medication name field, with the NHS Dictionary of Medicines and
 * Devices (dm+d) behind it: type a few letters and pick the product, which
 * records its dm+d code. Typing a name that isn't in the list still works.
 */
export function MedicineLookup({
  id,
  value,
  dmdCode,
  onChange,
}: {
  id: string;
  value: string;
  dmdCode: string | null | undefined;
  onChange: (name: string, dmdCode: string | null) => void;
}) {
  const [term, setTerm] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  // Wait for a pause in typing before searching.
  useEffect(() => {
    const timer = setTimeout(() => setTerm(value), 250);
    return () => clearTimeout(timer);
  }, [value]);

  const { data, isFetching } = useMedicineSearch(term.length >= 2 ? term : "");
  const results = data?.data ?? [];
  const available = data?.available;

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) setIsOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  function pick(product: DmdProduct) {
    onChange(product.name, product.dmd_id);
    setIsOpen(false);
  }

  const showList = isOpen && value.trim().length >= 2 && results.length > 0 && !dmdCode;

  return (
    <div ref={containerRef} className="relative">
      <Input
        id={id}
        required
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={`${id}-options`}
        placeholder={available === false ? "Medicine name" : "Start typing, e.g. paracetamol 500"}
        value={value}
        onChange={(e) => {
          // Editing the name means it's no longer the dm+d product picked.
          onChange(e.target.value, null);
          setIsOpen(true);
          setHighlight(0);
        }}
        onFocus={() => setIsOpen(true)}
        onKeyDown={(e) => {
          if (!showList) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHighlight((h) => Math.min(h + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlight((h) => Math.max(h - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(results[highlight]);
          } else if (e.key === "Escape") {
            setIsOpen(false);
          }
        }}
      />
      {showList && (
        <ul
          id={`${id}-options`}
          role="listbox"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-line bg-white py-1 shadow-lg"
        >
          {results.map((product, index) => (
            <li
              key={product.dmd_id}
              role="option"
              aria-selected={index === highlight}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(product);
              }}
              onMouseEnter={() => setHighlight(index)}
              className={`cursor-pointer px-3 py-2 text-sm ${index === highlight ? "bg-tealtint" : ""}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-ink">{product.name}</span>
                <span className="shrink-0 text-[10px] font-semibold tracking-wide text-inksoft uppercase">
                  {product.type === "vmp" ? "Generic" : "Brand"}
                </span>
              </div>
              {product.description && product.description !== product.name && (
                <div className="text-xs text-inksoft">{product.description}</div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs text-inksoft">
        {dmdCode
          ? `From the NHS dm+d list (code ${dmdCode}).`
          : available === false
            ? "The NHS medicine list (dm+d) hasn't been loaded yet, so type the name in full."
            : isFetching && value.trim().length >= 2
              ? "Searching the NHS dm+d list…"
              : "Pick from the NHS dm+d list, or type the name if it isn't there."}
      </p>
    </div>
  );
}
