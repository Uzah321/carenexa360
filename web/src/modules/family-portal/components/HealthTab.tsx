import { useState } from "react";
import { Card, CardBody, CardHeader, EmptyState, StatusBadge } from "../../../design-system";
import { formatDate, formatDateTime } from "../../../lib/preferences";
import { RESUSCITATION_LABELS } from "../../medical-history/categories";
import { observationLabel, readingText } from "../../observations/reading";
import { label, latestReadings } from "../format";
import type { FamilyHealth, FamilyIncident, FamilyObservation, FamilyServiceUser } from "../types";

export function HealthTab({
  serviceUser,
  health,
  observations,
  incidents,
}: {
  serviceUser: FamilyServiceUser;
  health: FamilyHealth;
  observations: FamilyObservation[];
  incidents: FamilyIncident[];
}) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <div className="grid gap-6 sm:grid-cols-2 lg:contents">
        <Card>
          <CardHeader>
            <span className="font-semibold text-ink">Allergies</span>
          </CardHeader>
          <CardBody>
            {health.allergies.length > 0 ? (
              <ul className="space-y-2 text-sm">
                {health.allergies.map((allergy) => (
                  <li key={allergy.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{allergy.name}</span>
                      {allergy.severity && (
                        <StatusBadge label={label(allergy.severity)} tone={allergy.severity === "severe" ? "danger" : "warning"} />
                      )}
                    </div>
                    {allergy.reaction && <p className="text-inksoft">{allergy.reaction}</p>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-inksoft">
                {serviceUser.no_known_allergies ? "No known allergies." : "No allergies recorded."}
              </p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <span className="font-semibold text-ink">Health conditions</span>
          </CardHeader>
          <CardBody>
            {health.conditions.length === 0 ? (
              <p className="text-sm text-inksoft">No conditions recorded.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {health.conditions.map((condition) => (
                  <li key={condition.id} className="flex flex-wrap justify-between gap-2">
                    <span className="text-ink">{condition.name}</span>
                    {condition.status === "in_remission" && <span className="text-inksoft">In remission</span>}
                  </li>
                ))}
              </ul>
            )}
            {serviceUser.resuscitation_status && (
              <p className="mt-4 border-t border-line pt-3 text-sm text-ink">
                <span className="text-inksoft">Resuscitation: </span>
                {RESUSCITATION_LABELS[serviceUser.resuscitation_status as keyof typeof RESUSCITATION_LABELS] ??
                  label(serviceUser.resuscitation_status)}
              </p>
            )}
          </CardBody>
        </Card>
      </div>

      <Readings observations={observations} />

      {health.immunisations.length > 0 && (
        <Card>
          <CardHeader>
            <span className="font-semibold text-ink">Vaccinations</span>
          </CardHeader>
          <CardBody>
            <ul className="divide-y divide-line text-sm">
              {health.immunisations.map((immunisation) => (
                <li key={immunisation.id} className="flex justify-between gap-3 py-2">
                  <span className="text-ink">{immunisation.name}</span>
                  <span className="text-inksoft">{formatDate(immunisation.date)}</span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader>
          <span className="font-semibold text-ink">Incidents</span>
        </CardHeader>
        <CardBody>
          {incidents.length === 0 ? (
            <EmptyState message="No incidents on record." />
          ) : (
            <ul className="space-y-3">
              {incidents.map((incident) => (
                <li key={incident.id} className="border-b border-line pb-3 last:border-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-ink">{label(incident.type)}</span>
                    <span className="flex items-center gap-2">
                      <span className="text-xs text-inksoft">{formatDate(incident.created_at)}</span>
                      <StatusBadge label={label(incident.severity)} tone={incident.severity === "low" ? "neutral" : "warning"} />
                    </span>
                  </div>
                  <p className="text-sm text-inksoft">{incident.description}</p>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

/** Latest reading of each kind, and the full last 30 days on request. */
function Readings({ observations }: { observations: FamilyObservation[] }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? observations : latestReadings(observations);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-semibold text-ink">Wellbeing readings</span>
          <span className="text-sm text-inksoft">Last 30 days</span>
        </div>
      </CardHeader>
      <CardBody>
        {observations.length === 0 ? (
          <EmptyState message="No readings recorded in the last 30 days." />
        ) : (
          <>
            <ul className="divide-y divide-line text-sm">
              {shown.map((reading) => (
                <li key={reading.id} className="flex flex-wrap justify-between gap-x-3 py-2">
                  <span className="text-inksoft">{label(observationLabel(reading.type))}</span>
                  <span className="text-right">
                    <span className="font-medium text-ink">{readingText(reading)}</span>
                    <span className="block text-xs text-inksoft">{formatDateTime(reading.recorded_at)}</span>
                  </span>
                </li>
              ))}
            </ul>
            {observations.length > shown.length || showAll ? (
              <button type="button" onClick={() => setShowAll((all) => !all)} className="mt-2 text-sm font-medium text-teal hover:text-teal/90">
                {showAll ? "Show latest only" : `Show all ${observations.length} readings`}
              </button>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
