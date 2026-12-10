import type { ReactNode } from "react";
import { Logo } from "../../../design-system/Logo";
import { useAuth } from "../../../lib/auth-context";

export function FamilyPortalLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-paper">
      <header className="bg-imperial">
        <div className="flex items-center justify-between px-4 py-4 sm:px-6">
          <Logo compact onDark />
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-lilac sm:inline">{user?.name}</span>
            <button
              type="button"
              onClick={() => void logout()}
              className="rounded-lg font-medium text-lilac transition-colors duration-150 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lilac focus-visible:ring-offset-2 focus-visible:ring-offset-imperial"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      {/* Full width: the tabs put cards side by side on wide screens. */}
      <main className="px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
