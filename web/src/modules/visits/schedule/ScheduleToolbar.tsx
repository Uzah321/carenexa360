import { CalendarDays, ChevronLeft, ChevronRight, Network, Settings2 } from "lucide-react";
import { useRef } from "react";
import type { Branch, VisitStatus } from "../../../lib/types";
import { branchOptionLabel } from "../../organization/branchLabel";
import { TIME_BANDS, TIME_BAND_LABEL, timeBandRange } from "../timeBands";
import { OptionList, PanelHeading, Popover, Segmented, ToggleRow } from "./controls";
import { ZOOM_LABEL, ZOOM_PX_PER_HOUR, type ScheduleDisplay, type Zoom } from "./prefs";
import { BAND_TONE, STATUS_LABEL, STATUS_TONE, TOOLBAR_BUTTON } from "./styles";

const STATUSES: VisitStatus[] = ["scheduled", "in_progress", "completed", "missed", "cancelled"];

export function ColourKey({
  colourBy,
  showRanges = true,
  className = "",
}: {
  colourBy: ScheduleDisplay["colourBy"];
  /** When each part of the day starts; left out of the compact footer. */
  showRanges?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-inksoft ${className}`}>
      {colourBy === "time"
        ? TIME_BANDS.map((band) => {
            const tone = BAND_TONE[band];
            return (
              <span key={band} className="flex items-center gap-1.5">
                <span className={`h-3 w-4 overflow-hidden rounded-full border ${tone.bg} ${tone.border}`}>
                  <span className={`block h-full w-1 ${tone.accent}`} />
                </span>
                {TIME_BAND_LABEL[band]}
                {showRanges && <span className="text-inksoft/70">{timeBandRange(band)}</span>}
              </span>
            );
          })
        : STATUSES.map((status) => (
            <span key={status} className="flex items-center gap-1.5">
              <span className={`h-3 w-4 overflow-hidden rounded-full border ${STATUS_TONE[status].bg} ${STATUS_TONE[status].border}`}>
                <span className={`block h-full w-1 ${STATUS_TONE[status].accent}`} />
              </span>
              {STATUS_LABEL[status]}
            </span>
          ))}
    </div>
  );
}

export function ScheduleToolbar({
  display,
  onDisplay,
  dateLabel,
  date,
  onDate,
  onPrev,
  onNext,
  onToday,
  isCurrent,
  branches,
  branchId,
  onBranch,
  isFetching,
}: {
  display: ScheduleDisplay;
  onDisplay: (patch: Partial<ScheduleDisplay>) => void;
  dateLabel: string;
  date: string;
  onDate: (date: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  /** Already showing today (or this week). */
  isCurrent: boolean;
  branches: Branch[];
  branchId: number | null;
  onBranch: (id: number | null) => void;
  isFetching: boolean;
}) {
  const dateInputRef = useRef<HTMLInputElement>(null);
  const branch = branches.find((b) => b.id === branchId);
  const unit = display.mode === "day" ? "day" : "week";

  function openDatePicker() {
    const input = dateInputRef.current;
    if (!input) return;
    try {
      input.showPicker();
    } catch {
      input.focus();
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <h1 className="mr-1 font-display text-lg font-semibold text-ink">Schedule</h1>

      <Segmented
        label="Day or week"
        value={display.mode}
        onChange={(mode) => onDisplay({ mode })}
        options={[
          { value: "day", label: "Day" },
          { value: "week", label: "Week" },
        ]}
      />
      <button type="button" onClick={onToday} disabled={isCurrent} className={TOOLBAR_BUTTON}>
        Today
      </button>

      <Popover
        label={branch ? branchOptionLabel(branch) : "All branches"}
        icon={<Network className="h-4 w-4 text-inksoft" aria-hidden />}
        active={branchId !== null}
      >
        {(close) => (
          <>
            <PanelHeading>Show the carers and clients of</PanelHeading>
            <OptionList<number | null>
              value={branchId}
              onChange={(id) => {
                onBranch(id);
                close();
              }}
              options={[
                { value: null, label: "All branches" },
                ...branches.map((b) => ({ value: b.id, label: branchOptionLabel(b) })),
              ]}
            />
          </>
        )}
      </Popover>

      <Segmented
        label="Rows show"
        value={display.view}
        onChange={(view) => onDisplay({ view })}
        options={[
          { value: "carer", label: "Carers" },
          { value: "client", label: "Clients" },
        ]}
      />

      <div className="order-last flex w-full items-center justify-center gap-1 sm:order-none sm:mx-auto sm:w-auto">
        <button type="button" onClick={onPrev} aria-label={`Previous ${unit}`} className={`${TOOLBAR_BUTTON} px-2`}>
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </button>
        <div className="relative">
          <button
            type="button"
            onClick={openDatePicker}
            className="flex h-9 min-w-[11rem] items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
            title="Pick a date"
          >
            <CalendarDays className="h-4 w-4 text-inksoft" aria-hidden />
            <span className="tabular-nums">{dateLabel}</span>
            {isFetching && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-teal" aria-label="Updating" />}
          </button>
          <input
            ref={dateInputRef}
            type="date"
            value={date}
            onChange={(e) => e.target.value && onDate(e.target.value)}
            tabIndex={-1}
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-0 w-full opacity-0"
          />
        </div>
        <button type="button" onClick={onNext} aria-label={`Next ${unit}`} className={`${TOOLBAR_BUTTON} px-2`}>
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      </div>

      <Popover
        label={<span className="sr-only 2xl:not-sr-only">Display options</span>}
        icon={<Settings2 className="h-4 w-4 text-inksoft" aria-hidden />}
        align="right"
        width="w-80"
      >
        {() => (
          <>
            <PanelHeading>Colour visits by</PanelHeading>
            <OptionList
              value={display.colourBy}
              onChange={(colourBy) => onDisplay({ colourBy })}
              options={[
                { value: "time", label: "Time of day" },
                { value: "status", label: "Status" },
              ]}
            />
            <ColourKey colourBy={display.colourBy} className="px-2 pb-2 pt-1" />

            <PanelHeading>Timeline size{display.mode === "week" ? " (day view)" : ""}</PanelHeading>
            <OptionList<Zoom>
              value={display.zoom}
              onChange={(zoom) => onDisplay({ zoom })}
              options={(Object.keys(ZOOM_PX_PER_HOUR) as Zoom[]).map((zoom) => ({
                value: zoom,
                label: ZOOM_LABEL[zoom],
                hint: `${ZOOM_PX_PER_HOUR[zoom]}px an hour`,
              }))}
            />

            <PanelHeading>Show</PanelHeading>
            <ToggleRow checked={display.showCancelled} onChange={(showCancelled) => onDisplay({ showCancelled })}>
              Cancelled visits
            </ToggleRow>
          </>
        )}
      </Popover>
    </div>
  );
}
