import { MoreVertical } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";

export interface RowAction {
  label: string;
  onClick: () => void;
  tone?: "default" | "danger";
  disabled?: boolean;
  hidden?: boolean;
}

/** Space between the menu and its button, and the least between it and the window's edge. */
const GAP = 4;
const EDGE = 8;

/**
 * The three-dots menu. It opens on top of the whole page rather than inside
 * the table or form it belongs to, whose scrolling box would cut it off,
 * and above the button when there's no room below.
 */
export function RowActionsMenu({ actions, label = "Actions" }: { actions: RowAction[]; label?: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const visibleActions = actions.filter((action) => !action.hidden);

  // Positioned before it's painted, and kept beside its button as things scroll.
  useLayoutEffect(() => {
    if (!isOpen) return;

    function place() {
      const trigger = triggerRef.current;
      const menu = menuRef.current;
      if (!trigger || !menu) return;

      const button = trigger.getBoundingClientRect();
      if (button.bottom < 0 || button.top > window.innerHeight) {
        setIsOpen(false);
        return;
      }

      menu.style.maxHeight = "";
      const height = menu.offsetHeight;
      const below = window.innerHeight - button.bottom - GAP - EDGE;
      const above = button.top - GAP - EDGE;
      const opensUp = height > below && above > below;
      const room = opensUp ? above : below;

      menu.style.maxHeight = `${room}px`;
      menu.style.top = `${opensUp ? button.top - GAP - Math.min(height, room) : button.bottom + GAP}px`;
      menu.style.left = `${Math.max(EDGE, Math.min(button.right, window.innerWidth - EDGE) - menu.offsetWidth)}px`;
    }

    place();
    // Capturing, so scrolling inside any panel counts and not just the window.
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    menuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) setIsOpen(false);
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isOpen]);

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    // Nothing behind the menu should react to keys pressed in it.
    event.stopPropagation();

    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
      return;
    }

    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = {
      ArrowDown: (current + 1) % items.length,
      ArrowUp: (current - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next !== undefined && items.length > 0) {
      event.preventDefault();
      items[next].focus();
    }
  }

  if (visibleActions.length === 0) {
    return null;
  }

  return (
    <div className="inline-block text-left">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex h-8 w-8 items-center justify-center rounded-lg text-inksoft transition-colors duration-150 hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
      >
        <MoreVertical className="h-4 w-4" aria-hidden />
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={label}
            onKeyDown={handleMenuKeyDown}
            onClick={(event) => event.stopPropagation()}
            className="animate-fade-in fixed z-[70] w-48 overflow-y-auto rounded-lg border border-line bg-white py-1 text-left shadow-lg print:hidden"
          >
            {visibleActions.map((action) => (
              <button
                key={action.label}
                type="button"
                role="menuitem"
                disabled={action.disabled}
                onClick={() => {
                  setIsOpen(false);
                  action.onClick();
                }}
                className={`block w-full px-3 py-2 text-left text-sm transition-colors duration-150 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
                  action.tone === "danger"
                    ? "text-coral hover:bg-coraltint focus-visible:bg-coraltint"
                    : "text-ink hover:bg-paper focus-visible:bg-paper"
                }`}
              >
                {action.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
