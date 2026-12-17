import type { Visit } from "../../lib/types";

/** Everyone on the call, one entry per place, null where nobody's assigned yet. */
export function visitStaff(visit: Visit): (string | null)[] {
  const others = (visit.co_carers ?? []).map((carer) => carer.carer_name);
  return [visit.carer_name ?? null, ...others];
}

/** "1 unassigned, Amy Moyo": the gap first, as a calendar entry cuts off the end. */
export function visitStaffSummary(visit: Visit): string {
  const staff = visitStaff(visit);
  const names = staff.filter((name): name is string => name !== null);
  const vacant = staff.length - names.length;
  if (names.length === 0) return staff.length > 1 ? `${staff.length} places unassigned` : "Unassigned";
  return [...(vacant > 0 ? [`${vacant} unassigned`] : []), ...names].join(", ");
}
