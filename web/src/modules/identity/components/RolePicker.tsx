import { StatusBadge } from "../../../design-system";
import { ASSIGNABLE_ROLES, FAMILY_MEMBER, FAMILY_MEMBER_SUMMARY, ROLE_SUMMARIES, sortRoles } from "../../../lib/access";

/**
 * Pick one or more roles. A person gets everything any of their roles
 * allows, so each option says briefly what it opens up. Roles the signed-in
 * user can't give are shown but disabled, so they can see why.
 *
 * With `allowFamily`, the Family Member role is offered too. It stands
 * alone: choosing it clears the staff roles, and choosing a staff role
 * clears it, because a relative's login never has staff access.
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
  const isFamily = value.includes(FAMILY_MEMBER);

  function toggle(role: string, checked: boolean) {
    if (role === FAMILY_MEMBER) {
      onChange(checked ? [FAMILY_MEMBER] : []);
      return;
    }
    const staff = value.filter((r) => r !== FAMILY_MEMBER);
    onChange(sortRoles(checked ? [...staff, role] : staff.filter((r) => r !== role)));
  }

  const familyId = `${idPrefix}-family-member`;

  return (
    <fieldset className="mb-4">
      <legend className="mb-1 block text-sm font-medium text-ink">Roles</legend>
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
      {allowFamily && (
        <>
          <p className="mb-1 mt-3 text-xs font-medium text-inksoft">Or, for a client's relative</p>
          <label
            htmlFor={familyId}
            className={`flex cursor-pointer gap-3 rounded-lg border px-3 py-2 ${isFamily ? "border-teal bg-tealtint/40" : "border-line"}`}
          >
            <input
              id={familyId}
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded border-line text-teal focus:ring-teal"
              checked={isFamily}
              onChange={(e) => toggle(FAMILY_MEMBER, e.target.checked)}
            />
            <span>
              <span className="block text-sm font-medium text-ink">{FAMILY_MEMBER}</span>
              <span className="block text-xs text-inksoft">{FAMILY_MEMBER_SUMMARY}</span>
            </span>
          </label>
        </>
      )}
      {value.length === 0 && <p className="mt-1 text-sm text-red-600">Choose at least one role.</p>}
    </fieldset>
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
