import { Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useServiceUsers } from "../../service-users/api";

interface ClientOption {
  id: number;
  name: string;
}

/**
 * Choose the clients a Family Member login sees in the family portal.
 * Lists active clients with a search box; clients already chosen show as
 * chips above, including any the list doesn't hold (such as a client who
 * has since been discharged), so nothing is dropped by accident.
 */
export function ClientPicker({
  idPrefix,
  value,
  onChange,
  known = [],
}: {
  idPrefix: string;
  value: readonly number[];
  onChange: (ids: number[]) => void;
  /** Names for clients already linked, in case they're not in the active list. */
  known?: readonly ClientOption[];
}) {
  const [search, setSearch] = useState("");
  const { data, isLoading } = useServiceUsers(1, { status: "active", perPage: 200 });

  const options = useMemo<ClientOption[]>(
    () =>
      (data?.data ?? [])
        .map((su) => ({ id: su.id, name: `${su.first_name} ${su.last_name}`.trim() }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [data],
  );
  const names = useMemo(() => {
    const map = new Map<number, string>();
    for (const option of [...known, ...options]) map.set(option.id, option.name);
    return map;
  }, [known, options]);

  const query = search.trim().toLowerCase();
  const shown = query ? options.filter((o) => o.name.toLowerCase().includes(query)) : options;

  function toggle(id: number, checked: boolean) {
    onChange(checked ? [...value, id] : value.filter((v) => v !== id));
  }

  return (
    <fieldset className="mb-4">
      <legend className="mb-1 block text-sm font-medium text-ink">Clients they can see</legend>
      <p className="mb-2 text-xs text-inksoft">
        They'll see these clients' visits, care plan, health and shared documents in the family portal, and nothing else.
      </p>

      {value.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {value.map((id) => (
            <span key={id} className="flex items-center gap-1 rounded-lg bg-tealtint py-0.5 pl-2 pr-1 text-xs font-medium text-teal">
              {names.get(id) ?? `Client ${id}`}
              <button
                type="button"
                onClick={() => toggle(id, false)}
                aria-label={`Remove ${names.get(id) ?? "this client"}`}
                className="rounded-lg p-0.5 hover:bg-white/60"
              >
                <X className="h-3 w-3" aria-hidden />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="rounded-lg border border-line">
        <div className="relative border-b border-line">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-inksoft" aria-hidden />
          <input
            id={`${idPrefix}-search`}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search clients"
            aria-label="Search clients"
            className="w-full rounded-t-lg border-0 bg-transparent py-2 pl-9 pr-3 text-sm text-ink placeholder:text-inksoft focus:outline-none focus:ring-0"
          />
        </div>
        <div className="max-h-48 overflow-y-auto py-1">
          {isLoading ? (
            <p className="px-3 py-2 text-sm text-inksoft">Loading clients…</p>
          ) : shown.length === 0 ? (
            <p className="px-3 py-2 text-sm text-inksoft">{query ? "No client matches that search." : "No active clients."}</p>
          ) : (
            shown.map((option) => {
              const id = `${idPrefix}-client-${option.id}`;
              return (
                <label key={option.id} htmlFor={id} className="flex cursor-pointer items-center gap-3 px-3 py-1.5 text-sm text-ink hover:bg-paper">
                  <input
                    id={id}
                    type="checkbox"
                    className="h-4 w-4 rounded border-line text-teal focus:ring-teal"
                    checked={value.includes(option.id)}
                    onChange={(e) => toggle(option.id, e.target.checked)}
                  />
                  {option.name}
                </label>
              );
            })
          )}
        </div>
      </div>
      {value.length === 0 && <p className="mt-1 text-sm text-red-600">Choose at least one client.</p>}
    </fieldset>
  );
}
