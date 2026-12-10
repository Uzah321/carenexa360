/**
 * `onDark` is for the imperial-purple sidebar and top bar: a gold mark and
 * light lettering in place of the purple mark and ink lettering.
 */
export function Logo({
  className = "",
  compact = false,
  onDark = false,
}: {
  className?: string;
  compact?: boolean;
  onDark?: boolean;
}) {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base font-bold ${
          onDark ? "bg-amber text-imperial" : "bg-teal text-white"
        }`}
      >
        C
      </span>
      {!compact && (
        <span className={`font-display text-lg font-bold tracking-tight ${onDark ? "text-white" : "text-ink"}`}>
          Care<span className={onDark ? "text-lilac" : "text-teal"}>Nexa</span>
          <span className={onDark ? "text-lilac/60" : "text-inksoft"}>360</span>
        </span>
      )}
    </div>
  );
}
