import { Card, CardBody, CardHeader, EmptyState } from "../../../design-system";
import type { FamilyVisit } from "../types";
import { VisitRow } from "./VisitRow";

function VisitList({ visits, emptyMessage }: { visits: FamilyVisit[]; emptyMessage: string }) {
  if (visits.length === 0) return <EmptyState message={emptyMessage} />;

  return (
    <ul className="divide-y divide-line">
      {visits.map((visit) => (
        <VisitRow key={visit.id} visit={visit} />
      ))}
    </ul>
  );
}

export function VisitsTab({ upcoming, recent }: { upcoming: FamilyVisit[]; recent: FamilyVisit[] }) {
  const completed = recent.filter((visit) => visit.status === "completed").length;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <span className="font-semibold text-ink">Next two weeks</span>
        </CardHeader>
        <CardBody>
          <VisitList visits={upcoming} emptyMessage="No visits scheduled in the next two weeks." />
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold text-ink">Last two weeks</span>
            {recent.length > 0 && (
              <span className="text-sm text-inksoft">
                {completed} of {recent.length} visits completed
              </span>
            )}
          </div>
        </CardHeader>
        <CardBody>
          <p className="mb-2 text-sm text-inksoft">Open a visit to see when the carer arrived and left, and what was done.</p>
          <VisitList visits={recent} emptyMessage="No visits in the last two weeks." />
        </CardBody>
      </Card>
    </div>
  );
}
