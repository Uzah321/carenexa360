import { Card, CardBody, CardHeader, EmptyState } from "../../../design-system";
import { todayIso } from "../../../lib/dates";
import { formatDate, formatDateTime } from "../../../lib/preferences";
import { observationLabel, readingText } from "../../observations/reading";
import { label, latestReadings } from "../format";
import type { FamilyPortalDetail } from "../types";
import { VisitRow } from "./VisitRow";

export function OverviewTab({ detail, onOpenTab }: { detail: FamilyPortalDetail; onOpenTab: (key: string) => void }) {
  const today = todayIso();
  const todaysVisits = detail.upcoming_visits.filter((visit) => visit.visit_date === today);
  const nextVisits = detail.upcoming_visits.filter((visit) => visit.visit_date !== today).slice(0, 3);
  const readings = latestReadings(detail.observations).slice(0, 4);
  const openConcerns = detail.concerns.filter((concern) => concern.status === "received" || concern.status === "investigating");

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card className="border-teal/30 bg-tealtint/30">
        <CardHeader>
          <span className="font-semibold text-ink">Today</span>
        </CardHeader>
        <CardBody>
          {todaysVisits.length === 0 ? (
            <p className="text-sm text-inksoft">No visit scheduled today.</p>
          ) : (
            <ul className="divide-y divide-line rounded-lg bg-white px-4">
              {todaysVisits.map((visit) => (
                <VisitRow key={visit.id} visit={visit} showDate={false} />
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <span className="font-semibold text-ink">Coming up</span>
        </CardHeader>
        <CardBody>
          {nextVisits.length === 0 ? (
            <EmptyState message="No further visits scheduled in the next two weeks." />
          ) : (
            <>
              <ul className="divide-y divide-line">
                {nextVisits.map((visit) => (
                  <VisitRow key={visit.id} visit={visit} />
                ))}
              </ul>
              <button type="button" onClick={() => onOpenTab("visits")} className="mt-2 text-sm font-medium text-teal hover:text-teal/90">
                See all visits →
              </button>
            </>
          )}
        </CardBody>
      </Card>

      <div className="grid gap-6 sm:grid-cols-2 lg:contents">
        <Card>
          <CardHeader>
            <span className="font-semibold text-ink">Care team</span>
          </CardHeader>
          <CardBody>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-inksoft">Care manager</dt>
                <dd className="font-medium text-ink">{detail.care_team.care_manager ?? "Not assigned yet"}</dd>
              </div>
              <div>
                <dt className="text-inksoft">Regular carers</dt>
                <dd className="font-medium text-ink">
                  {detail.care_team.carers.length === 0 ? "None in the last two weeks" : detail.care_team.carers.join(", ")}
                </dd>
              </div>
              {detail.organisation.name && (
                <div>
                  <dt className="text-inksoft">Care provider</dt>
                  <dd className="font-medium text-ink">{detail.organisation.name}</dd>
                </div>
              )}
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <span className="font-semibold text-ink">Latest wellbeing readings</span>
          </CardHeader>
          <CardBody>
            {readings.length === 0 ? (
              <p className="text-sm text-inksoft">No readings in the last 30 days.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {readings.map((reading) => (
                  <li key={reading.id} className="flex flex-wrap justify-between gap-x-3">
                    <span className="text-inksoft">{label(observationLabel(reading.type))}</span>
                    <span className="text-right">
                      <span className="font-medium text-ink">{readingText(reading)}</span>
                      <span className="block text-xs text-inksoft">{formatDateTime(reading.recorded_at)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={() => onOpenTab("health")} className="mt-3 text-sm font-medium text-teal hover:text-teal/90">
              See health & wellbeing →
            </button>
          </CardBody>
        </Card>
      </div>

      {openConcerns.length > 0 && (
        <Card className="lg:col-span-2">
          <CardHeader>
            <span className="font-semibold text-ink">Your open concerns</span>
          </CardHeader>
          <CardBody>
            <ul className="space-y-1 text-sm">
              {openConcerns.map((concern) => (
                <li key={concern.id} className="flex justify-between gap-3">
                  <span className="text-ink">{label(concern.category)}</span>
                  <span className="text-inksoft">
                    {label(concern.status)} · raised {formatDate(concern.received_date)}
                  </span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
