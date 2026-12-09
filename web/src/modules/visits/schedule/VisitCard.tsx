import { Ban, CircleCheck, CircleX, OctagonAlert, Pill, TriangleAlert, Users } from "lucide-react";
import { memo, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { Visit } from "../../../lib/types";
import type { VisitIssue } from "./issues";
import { describeVisit } from "./describe";
import type { CardTone } from "./styles";

/** The small status mark on a card; a plain scheduled call has none. */
export function StatusMark({ visit, className = "h-3 w-3" }: { visit: Visit; className?: string }) {
  switch (visit.status) {
    case "in_progress":
      return <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-amber" aria-label="In progress" />;
    case "completed":
      return <CircleCheck className={`${className} shrink-0 text-lime`} aria-label="Completed" />;
    case "missed":
      return <CircleX className={`${className} shrink-0 text-coral`} aria-label="Missed" />;
    case "cancelled":
      return <Ban className={`${className} shrink-0 text-inksoft`} aria-label="Cancelled" />;
    default:
      return null;
  }
}

export function IssueMark({ issues, className = "h-3 w-3" }: { issues?: VisitIssue[]; className?: string }) {
  if (!issues?.length) return null;
  return issues.some((i) => i.level === "error") ? (
    <OctagonAlert className={`${className} shrink-0 text-coral`} aria-label="Problem" />
  ) : (
    <TriangleAlert className={`${className} shrink-0 text-amber`} aria-label="Warning" />
  );
}

export function DoubleUpMark({ visit }: { visit: Visit }) {
  const required = visit.carers_required ?? 1;
  if (required < 2) return null;
  return (
    <span className="flex shrink-0 items-center gap-0.5 tabular-nums" aria-label={`Double-up, place ${visit.slot ?? 1} of ${required}`}>
      <Users className="h-3 w-3" aria-hidden />
      {visit.slot ?? 1}/{required}
    </span>
  );
}

interface VisitCardProps {
  visit: Visit;
  /** The name shown on the card: the client on a carer's row, the carer on a client's. */
  label: string;
  /** No carer on a client's row: shown in italics with a dashed edge. */
  vacant?: boolean;
  tone: CardTone;
  issues?: VisitIssue[];
  style: CSSProperties;
  /** Room for a second line (times and marks). */
  twoLines: boolean;
  highlighted: boolean;
  /** Where this card is being dragged from: shown faded under the moving copy. */
  isDragOrigin: boolean;
  /** A carer is being dragged and could be dropped here. */
  isDropHint: boolean;
  onPointerDown: (event: PointerEvent<HTMLElement>, visit: Visit, mode: "move" | "resize") => void;
  onKeyboardOpen: (visit: Visit, element: HTMLElement) => void;
  onContextMenu: (visit: Visit, x: number, y: number) => void;
}

export const VisitCard = memo(function VisitCard({
  visit,
  label,
  vacant = false,
  tone,
  issues,
  style,
  twoLines,
  highlighted,
  isDragOrigin,
  isDropHint,
  onPointerDown,
  onKeyboardOpen,
  onContextMenu,
}: VisitCardProps) {
  const hasError = issues?.some((i) => i.level === "error") ?? false;
  const width = typeof style.width === "number" ? style.width : 0;
  const showTimes = width >= 78;

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" || event.key === " " || event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
      event.preventDefault();
      onKeyboardOpen(visit, event.currentTarget);
    }
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-haspopup="menu"
      aria-label={describeVisit(visit, issues)}
      title={`${describeVisit(visit, issues)}\nClick for options · drag to move · drag the right edge to change the length`}
      data-visit-id={visit.id}
      data-carer-id={visit.carer_id ?? ""}
      onPointerDown={(e) => onPointerDown(e, visit, "move")}
      onKeyDown={handleKeyDown}
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu(visit, e.clientX, e.clientY);
      }}
      className={`group absolute flex cursor-grab select-none overflow-hidden rounded-lg border text-left shadow-sm transition-[box-shadow,filter,opacity] duration-150 hover:shadow-md hover:brightness-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal active:cursor-grabbing ${tone.bg} ${tone.text} ${
        vacant ? "border-dashed border-inksoft/50" : tone.border
      } ${visit.status === "cancelled" ? "opacity-70" : ""} ${hasError ? "ring-2 ring-coral/70" : ""} ${
        highlighted ? "z-10 ring-4 ring-teal animate-pulse" : ""
      } ${isDragOrigin ? "opacity-30" : ""} ${isDropHint ? "ring-2 ring-teal/40" : ""}`}
      style={{ ...style, touchAction: "none" }}
    >
      <span className={`w-1 shrink-0 ${tone.accent}`} aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col justify-center px-1.5 leading-tight">
        <div className="flex min-w-0 items-center gap-1">
          <span
            className={`truncate text-xs font-semibold ${vacant ? "italic text-inksoft" : ""} ${
              visit.status === "cancelled" ? "line-through decoration-1" : ""
            }`}
          >
            {label}
          </span>
          {!twoLines && (
            <>
              <StatusMark visit={visit} />
              <IssueMark issues={issues} />
            </>
          )}
        </div>
        {twoLines && (
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5 overflow-hidden text-[10px] font-medium text-inksoft">
            {/* Times first and never squeezed: the marks after them give way instead. */}
            {showTimes && (
              <span className="shrink-0 tabular-nums">
                {visit.start_time}–{visit.end_time}
              </span>
            )}
            <StatusMark visit={visit} />
            <DoubleUpMark visit={visit} />
            {visit.medication_tasks && <Pill className="h-3 w-3 shrink-0" aria-label="Medication" />}
            <IssueMark issues={issues} />
          </div>
        )}
      </div>
      <div
        onPointerDown={(e) => {
          e.stopPropagation();
          onPointerDown(e, visit, "resize");
        }}
        className="absolute right-0 top-0 h-full w-2 cursor-ew-resize bg-ink opacity-0 transition-opacity group-hover:opacity-15"
        style={{ touchAction: "none" }}
        aria-hidden
      />
    </div>
  );
});
