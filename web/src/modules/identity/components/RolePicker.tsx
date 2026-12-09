import { useState } from "react";
import { Link } from "react-router-dom";
import { StatusBadge } from "../../../design-system";
import { ACCESS, ASSIGNABLE_ROLES, FAMILY_MEMBER, FAMILY_MEMBER_SUMMARY, ROLE_SUMMARIES, sortRoles } from "../../../lib/access";
import { useAuth } from "../../../lib/auth-context";

/**
 * Pick one or more roles. A person gets everything any of their roles
 * allows, so each option says briefly what it opens up. Roles the signed-in
 * user can't give are shown but disabled, so they can see why.
 *
 * With `allowFamily`, the first choice is who the login is for: staff, or a
 * client's relative (the Family Member role). It sits at the top so it is
 * seen without scrolling. Family Member stands alone: a relative's login
 * never has staff access, so choosing it hides the staff roles.
 */
export function RolePicker({
  idPrefix,
  value,
  onChange,
  canGive = ASSIGNABLE_ROLES,
  allowFamily = false,
}: {
  idPrefix: string;
  value: readonly string[];
  onChange: (roles: string[]) => void;
  canGive?: readonly string[];
  allowFamily?: boolean;
}) {
  const { hasAnyRole } = useAuth();
  const isFamily = value.includes(FAMILY_MEMBER);
  // The staff roles picked before switching to Family Member, so switching
  // back doesn't lose them.
  const [lastStaff, setLastStaff] = useState<string[]>(() => value.filter((r) => r !== FAMILY_MEMBER));

  function chooseKind(family: boolean) {
    if (family === isFamily) return;
    onChange(family ? [FAMILY_MEMBER] : lastStaff);
  }

  function toggle(role: string, checked: boolean) {
    const next = sortRoles(checked ? [...value, role] : value.filter((r) => r !== role));
    setLastStaff(next);
    onChange(next);
  }

  return (
    <fieldset className="mb-4">
      <legend className="mb-1 block text-sm font-medium text-ink">Roles</legend>

      {allowFamily && (
        <div role="radiogroup" aria-label="Who is this login for?" className="mb-3 grid gap-2 sm:grid-cols-2">
          <KindOption
            id={`${idPrefix}-kind-staff`}
            name={`${idPrefix}-kind`}
            checked={!isFamily}
            onSelect={() => chooseKind(false)}
            title="Staff member"
            detail="Works for the company. Pick one or more staff roles."
          />
          <KindOption
            id={`${idPrefix}-kind-family`}
            name={`${idPrefix}-kind`}
            checked={isFamily}
            onSelect={() => chooseKind(true)}
            title={FAMILY_MEMBER}
            detail="A client's relative. Sees only the family portal."
          />
        </div>
      )}

      {isFamily ? (
        <p className="text-xs text-inksoft">{FAMILY_MEMBER_SUMMARY}</p>
      ) : (
        <>
          <p className="mb-2 text-xs text-inksoft">Give everything this person needs — their access is all of their roles combined.</p>
          <div className="divide-y divide-line rounded-lg border border-line">
            {ASSIGNABLE_ROLES.map((role) => {
              const id = `${idPrefix}-${role.replace(/\W+/g, "-").toLowerCase()}`;
              const disabled = !canGive.includes(role);
              return (
                <label key={role} htmlFor={id} className={`flex gap-3 px-3 py-2 ${disabled ? "opacity-50" : "cursor-pointer"}`}>
                  <input
                    id={id}
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-line text-teal focus:ring-teal"
                    checked={value.includes(role)}
                    disabled={disabled}
                    onChange={(e) => toggle(role, e.target.checked)}
                  />
                  <span>
                    <span className="block text-sm font-medium text-ink">{role}</span>
                    <span className="block text-xs text-inksoft">{ROLE_SUMMARIES[role]}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {value.length === 0 && <p className="mt-1 text-sm text-red-600">Choose at least one role.</p>}
          {!allowFamily && hasAnyRole(ACCESS.ADMINISTRATION) && (
            <p className="mt-2 text-xs text-inksoft">
              Setting up a login for a client's relative? Add it as a Family Member under{" "}
              <Link to="/roles-permissions" className="font-medium text-teal hover:underline">
                User Roles &amp; Permissions
              </Link>
              .
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}

function KindOption({
  id,
  name,
  checked,
  onSelect,
  title,
  detail,
}: {
  id: string;
  name: string;
  checked: boolean;
  onSelect: () => void;
  title: string;
  detail: string;
}) {
  return (
    <label
      htmlFor={id}
      className={`flex cursor-pointer gap-3 rounded-lg border px-3 py-2 transition-colors duration-150 ${
        checked ? "border-teal bg-tealtint/40" : "border-line hover:bg-paper"
      }`}
    >
      <input
        id={id}
        name={name}
        type="radio"
        className="mt-0.5 h-4 w-4 border-line text-teal focus:ring-teal"
        checked={checked}
        onChange={onSelect}
      />
      <span>
        <span className="block text-sm font-medium text-ink">{title}</span>
        <span className="block text-xs text-inksoft">{detail}</span>
      </span>
    </label>
  );
}

/** Roles as badges, highest access first. */
export function RoleBadges({ roles }: { roles: readonly string[] }) {
  if (roles.length === 0) return <>—</>;
  return (
    <span className="flex flex-wrap gap-1">
      {sortRoles(roles).map((role) => (
        <StatusBadge key={role} label={role} tone={role === FAMILY_MEMBER ? "info" : "neutral"} />
      ))}
    </span>
  );
}
