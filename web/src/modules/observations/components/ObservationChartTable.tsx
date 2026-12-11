import { formatDate, tenantDateAndTime } from "../../../lib/preferences";
import { OBSERVATION_TYPES, type Observation, type ObservationType } from "../../../lib/types";
import { observationLabel, readingText } from "../reading";

/** The worst score on a reading, NEWS2 or range-based: 0 normal, 1–2 watch, 3 act. */
function worstScore(observation: Observation): number {
  const scores = [...(observation.news2?.parameters ?? []), ...(observation.range_scores ?? [])].map((p) => p.score);
  return scores.length ? Math.max(...scores) : 0;
}

function cellTone(observation: Observation): string {
  if ((observation.alerts ?? []).length > 0 || worstScore(observation) >= 3) return "bg-coraltint text-coral font-semibold";
  if (worstScore(observation) > 0) return "bg-ambertint text-ink";
  return "text-ink";
}

interface Row {
  key: string;
  date: string;
  time: string;
  byType: Map<ObservationType, Observation>;
  recordedBy: string[];
}

/**
 * An observation chart: one row for each time readings were taken, one
 * column for each kind of reading. Readings outside the normal range are
 * shaded amber, and red where they score 3 or raised an alert.
 */
export function ObservationChartTable({
  observations,
  showDates,
  onOpen,
}: {
  observations: Observation[];
  showDates: boolean;
  onOpen: (observation: Observation) => void;
}) {
  const rowsByKey = new Map<string, Row>();
  const typesPresent = new Set<ObservationType>();

  for (const observation of observations) {
    const { date, time } = tenantDateAndTime(observation.recorded_at);
    const key = `${date} ${time}`;
    const row: Row = rowsByKey.get(key) ?? { key, date, time, byType: new Map(), recordedBy: [] };
    // Two readings of one kind at the same minute: keep the later-recorded one in view.
    if (!row.byType.has(observation.type)) row.byType.set(observation.type, observation);
    if (observation.recorded_by_name && !row.recordedBy.includes(observation.recorded_by_name)) {
      row.recordedBy.push(observation.recorded_by_name);
    }
    rowsByKey.set(key, row);
    typesPresent.add(observation.type);
  }

  const types = OBSERVATION_TYPES.filter((type) => typesPresent.has(type));
  const rows = [...rowsByKey.values()].sort((a, b) => b.key.localeCompare(a.key));

  if (rows.length === 0) return null;

  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full text-left text-sm">
        <thead className="bg-paper text-xs font-semibold tracking-wide text-inksoft uppercase">
          <tr>
            <th scope="col" className="sticky left-0 bg-paper px-3 py-2.5 whitespace-nowrap">
              {showDates ? "Date / time" : "Time"}
            </th>
            {types.map((type) => (
              <th key={type} scope="col" className="px-3 py-2.5 whitespace-nowrap">
                {observationLabel(type)}
              </th>
            ))}
            <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
              Recorded by
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr key={row.key} className="align-top">
              <th scope="row" className="sticky left-0 bg-white px-3 py-2 font-mono text-sm font-medium whitespace-nowrap text-ink">
                {showDates && <span className="mr-2 font-sans text-inksoft">{formatDate(row.date)}</span>}
                {row.time}
              </th>
              {types.map((type) => {
                const observation = row.byType.get(type);
                return (
                  <td key={type} className="px-1.5 py-1">
                    {observation ? (
                      <button
                        type="button"
                        onClick={() => onOpen(observation)}
                        title={observation.notes ?? "View this reading"}
                        className={`w-full rounded-lg px-1.5 py-1 text-left whitespace-nowrap transition-colors duration-150 hover:ring-1 hover:ring-teal ${cellTone(observation)}`}
                      >
                        {type === "news2" && observation.news2 ? `NEWS2 ${observation.news2.total}` : readingText(observation)}
                      </button>
                    ) : (
                      <span className="block px-1.5 py-1 text-line">—</span>
                    )}
                  </td>
                );
              })}
              <td className="px-3 py-2 text-xs whitespace-nowrap text-inksoft">{row.recordedBy.join(", ") || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
