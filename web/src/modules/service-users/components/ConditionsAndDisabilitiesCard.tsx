import { useState, type FormEvent } from "react";
import { Button, Card, Input, RowActionsMenu, StatusBadge, Suggestions } from "../../../design-system";
import { apiErrorMessage } from "../../../lib/api-error";
import { formatDate, tenantSettings } from "../../../lib/preferences";
import type { MedicalHistoryEntry } from "../../../lib/types";
import { useCreateMedicalHistoryEntry } from "../../medical-history/api";
import { CATEGORY_CONFIG, sortEntries, STATUS_LABELS, STATUS_TONE } from "../../medical-history/categories";

type Category = "condition" | "disability";

export interface EntryHandlers {
  onEdit: (entry: MedicalHistoryEntry) => void;
  onResolve: (entry: MedicalHistoryEntry) => void;
  onDelete: (entry: MedicalHistoryEntry) => void;
  canDelete: (entry: MedicalHistoryEntry) => boolean;
}

/** Conditions and disabilities, next to each other: two separate lists, added to independently. */
export function ConditionsAndDisabilitiesCard({
  serviceUserId,
  entries,
  isLoading,
  ...handlers
}: { serviceUserId: number; entries: MedicalHistoryEntry[]; isLoading: boolean } & EntryHandlers) {
  return (
    <Card>
      <div className="grid grid-cols-1 divide-y divide-line lg:grid-cols-2 lg:divide-x lg:divide-y-0">
        {(["condition", "disability"] as const).map((category) => (
          <HistoryList
            key={category}
            category={category}
            serviceUserId={serviceUserId}
            entries={entries.filter((entry) => entry.category === category)}
            isLoading={isLoading}
            {...handlers}
          />
        ))}
      </div>
    </Card>
  );
}

function HistoryList({
  category,
  serviceUserId,
  entries,
  isLoading,
  onEdit,
  onResolve,
  onDelete,
  canDelete,
}: { category: Category; serviceUserId: number; entries: MedicalHistoryEntry[]; isLoading: boolean } & EntryHandlers) {
  const config = CATEGORY_CONFIG[category];
  const create = useCreateMedicalHistoryEntry(serviceUserId);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleAdd(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setError(null);
    if (entries.some((entry) => entry.status !== "resolved" && entry.name.toLowerCase() === trimmed.toLowerCase())) {
      setError(`${trimmed} is already on the list.`);
      return;
    }
    try {
      await create.mutateAsync({ category, name: trimmed });
      setName("");
    } catch (err) {
      setError(apiErrorMessage(err, "Could not add this. Please try again."));
    }
  }

  return (
    <section aria-label={config.title} className="min-w-0 px-4 py-3">
      <h3 className="text-ink">
        {config.title}
        {entries.length > 0 && <span className="ml-2 text-sm text-inksoft">{entries.length}</span>}
      </h3>

      <form onSubmit={handleAdd} className="mt-2 flex gap-2">
        <Input
          aria-label={`Add a ${config.noun.toLowerCase()}`}
          placeholder={`Add a ${config.noun.toLowerCase()}`}
          list={`quick-${category}-options`}
          maxLength={255}
          className="py-1.5!"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
        />
        {config.suggestions && <Suggestions id={`quick-${category}-options`} items={tenantSettings().reference_data[config.suggestions] ?? []} />}
        <Button type="submit" variant="secondary" className="px-3 py-1.5" disabled={!name.trim()} isLoading={create.isPending}>
          Add
        </Button>
      </form>
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-600">
          {error}
        </p>
      )}

      {isLoading ? (
        <p className="mt-3 text-sm text-inksoft">Loading…</p>
      ) : entries.length === 0 ? (
        <p className="mt-3 text-sm text-inksoft italic">{config.emptyMessage}</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {sortEntries(entries).map((entry) => {
            const facts = [
              entry.started_on ? `${config.startedLabel} ${formatDate(entry.started_on)}` : null,
              entry.ended_on ? `${config.endedLabel} ${formatDate(entry.ended_on)}` : null,
              entry.provider,
            ].filter(Boolean);
            return (
              <li key={entry.id} className="flex items-start gap-2 py-1.5">
                <div className="min-w-0 flex-1 pt-1 text-sm">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={`font-medium ${entry.status === "resolved" ? "text-inksoft" : "text-ink"}`}>{entry.name}</span>
                    {/* Being on the list already says it's active. */}
                    {entry.status && entry.status !== "active" && <StatusBadge label={STATUS_LABELS[entry.status]} tone={STATUS_TONE[entry.status]} />}
                  </p>
                  {facts.length > 0 && <p className="text-xs text-inksoft">{facts.join(" · ")}</p>}
                  {entry.notes && <p className="text-xs whitespace-pre-line text-inksoft">{entry.notes}</p>}
                </div>
                <RowActionsMenu
                  label={`Actions for ${entry.name}`}
                  actions={[
                    { label: "Edit details", onClick: () => onEdit(entry) },
                    { label: "Mark resolved", onClick: () => onResolve(entry), hidden: !config.statuses || entry.status === "resolved" },
                    { label: "Remove", tone: "danger", onClick: () => onDelete(entry), hidden: !canDelete(entry) },
                  ]}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
