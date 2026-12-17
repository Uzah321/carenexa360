import type { LucideIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { Visit } from "../../../lib/types";
import { StatusMark } from "./VisitCard";
import { STATUS_LABEL } from "./styles";
import { formatDuration, formatLongDate, visitMinutes } from "./time";

export interface VisitMenuAction {
  key: string;
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  tone?: "danger";
}

/**
 * The options for one visit, opened where it was clicked. Only actions the
 * signed-in user may take are passed in; the destructive ones (unassign,
 * cancel) sit apart at the bottom and each asks for confirmation.
 */
export function VisitMenu({
  visit,
  x,
  y,
  actions,
  onClose,
}: {
  visit: Visit;
  x: number;
  y: number;
  actions: VisitMenuAction[];
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });
  const regular = actions.filter((a) => a.tone !== "danger");
  const destructive = actions.filter((a) => a.tone === "danger");

  // Keep the whole menu on screen: flip left/up near the window's edges.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const { width, height } = menu.getBoundingClientRect();
    const margin = 8;
    setPosition({
      left: x + width + margin > window.innerWidth ? Math.max(margin, x - width) : x,
      top: y + height + margin > window.innerHeight ? Math.max(margin, y - height) : y,
    });
    menu.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
  }, [x, y]);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) onClose();
    }
    // Anything scrolling under the menu would leave it pointing at the wrong card.
    function onScroll(event: Event) {
      if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) return;
      onClose();
    }
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]") ?? []);
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      onClose();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  }

  function item(action: VisitMenuAction) {
    const Icon = action.icon;
    return (
      <button
        key={action.key}
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          action.onSelect();
        }}
        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors duration-150 focus-visible:outline-none ${
          action.tone === "danger"
            ? "text-coral hover:bg-coraltint focus-visible:bg-coraltint"
            : "text-ink hover:bg-paper focus-visible:bg-paper"
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden />
        {action.label}
      </button>
    );
  }

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Options for ${visit.service_user_name ?? "this visit"}`}
      onKeyDown={handleKeyDown}
      className="animate-fade-in fixed z-[90] w-64 rounded-lg border border-line bg-white p-1.5 shadow-xl"
      style={position}
    >
      <div className="border-b border-line px-2.5 pb-2 pt-1">
        <p className="truncate text-sm font-semibold text-ink">{visit.service_user_name ?? "Visit"}</p>
        {visit.title && <p className="truncate text-xs font-medium text-ink">{visit.title}</p>}
        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-inksoft">
          <span className="tabular-nums">
            {formatLongDate(visit.visit_date)} · {visit.start_time}–{visit.end_time} ({formatDuration(visitMinutes(visit))})
          </span>
        </p>
        <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-inksoft">
          <StatusMark visit={visit} />
          {STATUS_LABEL[visit.status]} · {visit.carer_name ?? "No carer assigned"}
        </p>
      </div>
      <div className="pt-1">{regular.map(item)}</div>
      {destructive.length > 0 && <div className="mt-1 border-t border-line pt-1">{destructive.map(item)}</div>}
    </div>,
    document.body,
  );
}
