import { ArrowDownUp, CalendarDays, ListFilter, OctagonAlert, Search, TriangleAlert, X } from "lucide-react";
import type { VisitIssue } from "./issues";
import { OptionList, PanelHeading, Popover, ToggleRow } from "./controls";
import type { ScheduleView } from "./prefs";

export type RowSort = "name" | "most" | "least" | "earliest";
export type RowFilter = "all" | "booked" | "free";

const SORT_LABEL: Record<RowSort, string> = {
  name: "Name (A–Z)",
  most: "Most hours first",
  least: "Fewest hours first",
  earliest: "First visit of the day",
};

export function RowsToolbar({
  view,
  search,
  onSearch,
  sort,
  onSort,
  filter,
  onFilter,
  checkedInOnly,
  onCheckedInOnly,
  canFilterCheckedIn,
  shown,
  total,
  onReset,
  focusName,
  onClearFocus,
  issues,
  onSelectIssue,
}: {
  view: ScheduleView;
  search: string;
  onSearch: (value: string) => void;
  sort: RowSort;
  onSort: (sort: RowSort) => void;
  filter: RowFilter;
  onFilter: (filter: RowFilter) => void;
  checkedInOnly: boolean;
  onCheckedInOnly: (value: boolean) => void;
  /** Only when viewing today, and allowed to see who's on duty. */
  canFilterCheckedIn: boolean;
  shown: number;
  total: number;
  onReset: () => void;
  /** "Go to client calendar": the one client being shown. */
  focusName: string | null;
  onClearFocus: () => void;
  issues: { list: VisitIssue[]; errors: number; warnings: number };
  onSelectIssue: (visitId: number) => void;
}) {
  const noun = view === "carer" ? "carer" : "client";
  const many = (count: number) => `${count} ${noun}${count === 1 ? "" : "s"}`;
  const filtered = filter !== "all" || (checkedInOnly && canFilterCheckedIn) || search.trim() !== "";

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-white px-3 py-2">
      <Popover label={<span className="hidden sm:inline">Sort by</span>} icon={<ArrowDownUp className="h-4 w-4 text-inksoft" aria-hidden />}>
        {(close) => (
          <>
            <PanelHeading>Sort {noun}s by</PanelHeading>
            <OptionList<RowSort>
              value={sort}
              onChange={(value) => {
                onSort(value);
                close();
              }}
              options={(Object.keys(SORT_LABEL) as RowSort[]).map((value) => ({ value, label: SORT_LABEL[value] }))}
            />
          </>
        )}
      </Popover>

      <label className="relative flex min-w-[10rem] flex-1 items-center sm:max-w-xs">
        <span className="sr-only">Search {noun}s</span>
        <Search className="pointer-events-none absolute left-2.5 h-4 w-4 text-inksoft" aria-hidden />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={`Search ${noun}s`}
          className="h-9 w-full rounded-lg border border-line bg-white pl-8 pr-2 text-sm text-ink shadow-sm placeholder:text-inksoft focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/30"
        />
      </label>

      <Popover
        label={<span className="hidden sm:inline">Filters</span>}
        icon={<ListFilter className="h-4 w-4 text-inksoft" aria-hidden />}
        active={filter !== "all" || (checkedInOnly && canFilterCheckedIn)}
      >
        {() => (
          <>
            <PanelHeading>Show</PanelHeading>
            <OptionList<RowFilter>
              value={filter}
              onChange={onFilter}
              options={[
                { value: "all", label: `All ${noun}s` },
                { value: "booked", label: view === "carer" ? "Carers with visits" : "Clients with visits" },
                { value: "free", label: view === "carer" ? "Carers with no visits" : "Clients with no care booked" },
              ]}
            />
            {view === "carer" && canFilterCheckedIn && (
              <ToggleRow checked={checkedInOnly} onChange={onCheckedInOnly}>
                Only carers checked in now
              </ToggleRow>
            )}
          </>
        )}
      </Popover>

      {focusName && (
        <span className="flex h-9 items-center gap-1.5 rounded-full bg-tealtint pl-3 pr-1 text-sm font-medium text-teal">
          <CalendarDays className="h-4 w-4" aria-hidden />
          <span className="max-w-[12rem] truncate">{focusName}</span>
          <button
            type="button"
            onClick={onClearFocus}
            aria-label="Show every client again"
            className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/60"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </span>
      )}

      <div className="ml-auto flex items-center gap-3">
        <span className="hidden text-sm text-inksoft md:inline">
          {filtered ? (
            <>
              Showing {shown} of {many(total)} ·{" "}
              <button type="button" onClick={onReset} className="font-medium text-teal hover:underline">
                Show all
              </button>
            </>
          ) : (
            total === 1 ? `Showing ${many(1)}` : `Showing all ${many(total)}`
          )}
        </span>

        <Popover
          align="right"
          width="w-96"
          label="Conflicts"
          badge={
            <span className="ml-1 flex items-center gap-1">
              <span
                className={`flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
                  issues.errors > 0 ? "bg-coral text-white" : "bg-paper text-inksoft"
                }`}
                title="Problems: double-booked, missed, or due with no carer"
              >
                <OctagonAlert className="h-3 w-3" aria-hidden />
                {issues.errors}
              </span>
              <span
                className={`flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
                  issues.warnings > 0 ? "bg-amber text-white" : "bg-paper text-inksoft"
                }`}
                title="Warnings: running late, still checked in, or missing a skill"
              >
                <TriangleAlert className="h-3 w-3" aria-hidden />
                {issues.warnings}
              </span>
            </span>
          }
        >
          {(close) =>
            issues.list.length === 0 ? (
              <p className="px-2 py-3 text-sm text-inksoft">Nothing needs attention.</p>
            ) : (
              <ul className="flex flex-col">
                {issues.list.map((issue, index) => (
                  <li key={`${issue.visitId}-${issue.title}-${index}`}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectIssue(issue.visitId);
                        close();
                      }}
                      className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left transition-colors duration-150 hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
                    >
                      {issue.level === "error" ? (
                        <OctagonAlert className="mt-0.5 h-4 w-4 shrink-0 text-coral" aria-hidden />
                      ) : (
                        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber" aria-hidden />
                      )}
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-ink">{issue.title}</span>
                        <span className="block text-xs text-inksoft">{issue.detail}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          }
        </Popover>
      </div>
    </div>
  );
}
