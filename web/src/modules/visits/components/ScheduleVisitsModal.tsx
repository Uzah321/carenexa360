import { ChevronDown, ClipboardList, Trash2, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Alert, Button, Checkbox, FormField, Input, Modal, Select, SelectWithOther, TagInput, Textarea } from "../../../design-system";
import { deliversVisits } from "../../../lib/access";
import { apiErrorMessage, apiFieldErrors } from "../../../lib/api-error";
import { todayIso } from "../../../lib/dates";
import { tenantSettings } from "../../../lib/preferences";
import type { ServiceUser } from "../../../lib/types";
import { useStaff } from "../../staff/api";
import { useCreateVisit } from "../api";
import { bookedUntil, DEFAULT_WEEKS_AHEAD, latestEndDate, occurrenceDates, WEEKDAYS } from "../occurrences";
import { formatDuration, formatLongDate, timeToMinutes } from "../schedule/time";

const FORM_ID = "schedule-visits-form";
const MAX_CARERS = 4;

/**
 * Books visits from a client's own calendar: one visit, or the same one
 * repeated on chosen days of the week. They're ordinary visits, so they're
 * on the Schedule and the carers' My Day as soon as they're saved.
 */
export function ScheduleVisitsModal({ serviceUser, date, onClose }: { serviceUser: ServiceUser; date?: string; onClose: () => void }) {
  const create = useCreateVisit();
  const { data: staff } = useStaff(1, 500);

  const [title, setTitle] = useState("");
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [startDate, setStartDate] = useState(date ?? todayIso());
  const [endDate, setEndDate] = useState("");
  const [showDates, setShowDates] = useState(false);
  const [isElsewhere, setIsElsewhere] = useState(false);
  const [location, setLocation] = useState("");
  // Starts with as many places as the client's profile says they need.
  const [carers, setCarers] = useState<(number | null)[]>(() =>
    Array.from({ length: Math.min(MAX_CARERS, serviceUser.carers_per_visit ?? 1) }, () => null),
  );
  const [careTasks, setCareTasks] = useState<string[]>([]);
  const [hasMedication, setHasMedication] = useState(false);
  const [notes, setNotes] = useState("");
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [hasTried, setHasTried] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Set once the visits are booked but something about them needs saying.
  const [warnings, setWarnings] = useState<string[]>([]);

  const repeats = weekdays.length > 0;
  const until = bookedUntil(startDate, endDate);
  const dates = repeats ? occurrenceDates(startDate, until, weekdays) : startDate ? [startDate] : [];
  const minutes = startTime && endTime ? timeToMinutes(endTime) - timeToMinutes(startTime) : 0;

  const careTeam = new Set((serviceUser.carers ?? []).map((carer) => carer.id));
  const available = (staff?.data ?? []).filter((member) => member.employment_status !== "inactive" && (deliversVisits(member.roles) || careTeam.has(member.user_id)));
  const inTeam = available.filter((member) => careTeam.has(member.user_id));
  const others = available.filter((member) => !careTeam.has(member.user_id));

  const problems: Record<string, string> = {
    ...(title.trim() ? {} : { title: "Choose the type of visit." }),
    ...(startTime ? {} : { start_time: "Set a start time." }),
    ...(endTime ? (startTime && minutes <= 0 ? { end_time: "The end time must be after the start time." } : {}) : { end_time: "Set an end time." }),
    ...(startDate ? {} : { visit_date: "Set a date." }),
    ...(isElsewhere && !location.trim() ? { location: "Say where the visit is." } : {}),
    ...(repeats && startDate && dates.length === 0 ? { "recurrence.weekdays": "None of those days fall between the start and end dates." } : {}),
  };
  // Nothing is marked wrong until they've tried to save; after that each
  // message goes as soon as it's put right.
  const errors = hasTried ? { ...serverErrors, ...problems } : {};

  function toggleDay(day: number) {
    setWeekdays((days) => (days.includes(day) ? days.filter((d) => d !== day) : [...days, day]));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setHasTried(true);
    setServerErrors({});
    setMessage(null);
    if (Object.keys(problems).length > 0) return;

    const [first, ...rest] = carers;
    try {
      const result = await create.mutateAsync({
        service_user_id: serviceUser.id,
        title: title.trim(),
        visit_date: startDate,
        start_time: startTime,
        end_time: endTime,
        location: isElsewhere ? location.trim() : null,
        carer_id: first ?? null,
        carers_required: carers.length,
        additional_carer_ids: rest,
        care_tasks: careTasks,
        medication_tasks: hasMedication,
        notes: notes.trim() || undefined,
        recurrence: repeats ? { weekdays, until } : undefined,
        prevent_duplicates: true,
      });
      if (result.warnings.length > 0) setWarnings(result.warnings);
      else onClose();
    } catch (err) {
      setServerErrors(apiFieldErrors(err));
      setMessage(apiErrorMessage(err, "Could not book this. Please try again."));
    }
  }

  if (warnings.length > 0) {
    return (
      <Modal isOpen onClose={onClose} title="Visits booked" footer={<Button onClick={onClose}>Done</Button>}>
        <Alert tone="warning" title="Booked, but check this">
          {warnings.join(" ")}
        </Alert>
      </Modal>
    );
  }

  const weekdayDates = WEEKDAYS.filter((day) => weekdays.includes(day.value)).map((day) => {
    const own = dates.filter((d) => new Date(`${d}T00:00:00`).getDay() === day.value);
    return { day, first: own[0], last: own[own.length - 1] };
  });

  return (
    <Modal
      isOpen
      size="wide"
      onClose={onClose}
      title={`Schedule visits for ${serviceUser.first_name} ${serviceUser.last_name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button form={FORM_ID} type="submit" isLoading={create.isPending}>
            {dates.length > 1 ? `Create ${dates.length} visits` : "Create visit"}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} noValidate>
        {message && (
          <div className="mb-4" role="alert">
            <Alert tone="danger">{message}</Alert>
          </div>
        )}
        <div className="grid grid-cols-1 gap-x-6 lg:grid-cols-[1.15fr_1fr]">
          <div>
            <FormField label="Visit type" htmlFor="sv-title" required error={errors.title}>
              <SelectWithOther
                id="sv-title"
                options={tenantSettings().reference_data.visit_types ?? []}
                placeholder="Choose a visit type"
                otherPlaceholder="Name this visit"
                value={title}
                onChange={setTitle}
              />
            </FormField>

            <fieldset className="mb-4">
              <legend className="mb-1 text-sm font-medium text-ink">Repeat on</legend>
              <div className="grid grid-cols-8 overflow-hidden rounded-lg border border-line text-center text-sm">
                <DayToggle
                  label="All"
                  isOn={weekdays.length === 7}
                  onToggle={() => setWeekdays(weekdays.length === 7 ? [] : WEEKDAYS.map((day) => day.value))}
                  ariaLabel="Every day"
                />
                {WEEKDAYS.map((day) => (
                  <DayToggle key={day.value} label={day.short} ariaLabel={day.long} isOn={weekdays.includes(day.value)} onToggle={() => toggleDay(day.value)} />
                ))}
              </div>
              {errors["recurrence.weekdays"] && <p className="mt-1 text-sm text-red-600">{errors["recurrence.weekdays"]}</p>}
              <p className="mt-1 text-xs text-inksoft" aria-live="polite">
                {repeats
                  ? `You are creating ${dates.length} visit${dates.length === 1 ? "" : "s"}, up to ${formatLongDate(until)}.`
                  : "Leave every day unticked for a single visit."}
              </p>
            </fieldset>

            <div className="grid grid-cols-2 gap-x-3">
              <FormField label="Start time" htmlFor="sv-start" required error={errors.start_time}>
                <Input id="sv-start" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
              </FormField>
              <FormField label="End time" htmlFor="sv-end" required error={errors.end_time}>
                <Input id="sv-end" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
              </FormField>
              {minutes > 0 && (
                <p className="col-span-2 -mt-2 mb-4 text-sm text-inksoft">
                  Duration: <span className="font-semibold text-ink">{formatDuration(minutes)}</span>
                </p>
              )}
              <FormField label={repeats ? "Start date" : "Date"} htmlFor="sv-from" required error={errors.visit_date}>
                <Input id="sv-from" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </FormField>
              {repeats && (
                <FormField
                  label="End date (optional)"
                  htmlFor="sv-until"
                  error={errors["recurrence.until"]}
                  hint={endDate ? undefined : `Without one, the next ${DEFAULT_WEEKS_AHEAD} weeks are booked.`}
                >
                  <Input
                    id="sv-until"
                    type="date"
                    min={startDate}
                    max={startDate ? latestEndDate(startDate) : undefined}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </FormField>
              )}
            </div>

            {repeats && dates.length > 0 && (
              <div className="mb-4">
                <button
                  type="button"
                  aria-expanded={showDates}
                  className="inline-flex items-center gap-1 text-sm font-medium text-teal hover:text-teal/80"
                  onClick={() => setShowDates(!showDates)}
                >
                  {showDates ? "Hide" : "Show"} first and last dates
                  <ChevronDown className={`size-4 transition-transform ${showDates ? "rotate-180" : ""}`} aria-hidden />
                </button>
                {showDates && (
                  <table className="mt-2 w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-inksoft">
                        <th className="py-1 font-medium">Day</th>
                        <th className="py-1 font-medium">First visit</th>
                        <th className="py-1 font-medium">Last visit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line text-ink">
                      {weekdayDates.map(({ day, first, last }) => (
                        <tr key={day.value}>
                          <td className="py-1">{day.long}</td>
                          <td className="py-1">{first ? formatLongDate(first) : "None"}</td>
                          <td className="py-1">{last ? formatLongDate(last) : "None"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            <FormField
              label="Location"
              htmlFor="sv-location"
              error={errors.location}
              hint={isElsewhere ? "Carers still check in by how close they are to the client's home, so they'll need an override code from the office for this visit." : undefined}
            >
              <Select id="sv-location" value={isElsewhere ? "elsewhere" : "home"} onChange={(e) => setIsElsewhere(e.target.value === "elsewhere")}>
                <option value="home">Client's home{serviceUser.address ? `: ${serviceUser.address.replaceAll("\n", ", ")}` : ""}</option>
                <option value="elsewhere">Somewhere else</option>
              </Select>
              {isElsewhere && (
                <Input
                  className="mt-2"
                  aria-label="Where the visit is"
                  placeholder="e.g. Outpatients, Royal Bolton Hospital"
                  maxLength={255}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              )}
            </FormField>
          </div>

          <div>
            <p className="mb-1 text-sm font-medium text-ink">Assigned staff</p>
            <div className="mb-4 space-y-2 rounded-lg bg-paper p-2">
              {carers.map((carerId, index) => (
                <div key={index} className="rounded-lg border border-line bg-white px-3 py-2.5">
                  <div className="mb-2 flex items-center gap-2">
                    <UserRound className="size-5 rounded-full bg-paper p-0.5 text-inksoft" aria-hidden />
                    <label htmlFor={`sv-carer-${index}`} className="flex-1 text-sm font-medium text-ink">
                      Attendee {index + 1}
                    </label>
                    {carers.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove attendee ${index + 1}`}
                        className="rounded-lg p-1 text-inksoft hover:bg-paper hover:text-coral focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
                        onClick={() => setCarers(carers.filter((_, i) => i !== index))}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    )}
                  </div>
                  <Select
                    id={`sv-carer-${index}`}
                    value={carerId ?? ""}
                    onChange={(e) => setCarers(carers.map((id, i) => (i === index ? (e.target.value ? Number(e.target.value) : null) : id)))}
                  >
                    <option value="">Unassigned</option>
                    {[
                      { label: `${serviceUser.first_name}'s care team`, members: inTeam },
                      { label: inTeam.length > 0 ? "Other staff" : "Staff", members: others },
                    ]
                      .filter((group) => group.members.length > 0)
                      .map((group) => (
                        <optgroup key={group.label} label={group.label}>
                          {group.members.map((member) => (
                            <option key={member.user_id} value={member.user_id} disabled={member.user_id !== carerId && carers.includes(member.user_id)}>
                              {member.name}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                  </Select>
                </div>
              ))}
              {(errors.carer_id || errors.additional_carer_ids) && <p className="px-1 text-sm text-red-600">{errors.carer_id ?? errors.additional_carer_ids}</p>}
              {carers.length < MAX_CARERS && (
                <button
                  type="button"
                  className="w-full rounded-lg border border-line bg-white py-2 text-sm font-medium text-ink hover:bg-tealtint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
                  onClick={() => setCarers([...carers, null])}
                >
                  + Add attendee
                </button>
              )}
            </div>

            <FormField label="Care tasks" htmlFor="sv-tasks">
              <TagInput id="sv-tasks" suggestions={tenantSettings().reference_data.care_tasks} value={careTasks} onChange={setCareTasks} placeholder="e.g. Morning wash" />
              {careTasks.length === 0 && (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-inksoft">
                  <ClipboardList className="size-3.5" aria-hidden /> Carers tick these off during the visit.
                </p>
              )}
            </FormField>
            <div className="mb-4">
              <Checkbox id="sv-medication" label="Medication to be given or prompted" checked={hasMedication} onChange={(e) => setHasMedication(e.target.checked)} />
            </div>
            <FormField label="Visit notes" htmlFor="sv-notes">
              <Textarea id="sv-notes" rows={3} placeholder="Anything the carer needs to know for this visit" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </FormField>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function DayToggle({ label, ariaLabel, isOn, onToggle }: { label: string; ariaLabel: string; isOn: boolean; onToggle: () => void }) {
  return (
    <label
      className={`flex cursor-pointer flex-col items-center gap-1.5 border-l border-line py-2 transition-colors first:border-l-0 has-focus-visible:ring-2 has-focus-visible:ring-teal has-focus-visible:ring-inset ${
        isOn ? "bg-tealtint font-semibold text-teal" : "text-ink hover:bg-paper"
      }`}
    >
      <input type="checkbox" className="size-4 rounded border-line focus:outline-none" aria-label={ariaLabel} checked={isOn} onChange={onToggle} />
      <span aria-hidden>{label}</span>
    </label>
  );
}
