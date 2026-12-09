import { Card, CardBody, CardHeader, EmptyState, StatusBadge } from "../../../design-system";
import { formatDate, formatDateTime } from "../../../lib/preferences";
import { administrationLabel, administrationTone } from "../../medications/administration";
import type { FamilyMedication, FamilyMedicationRecord } from "../types";

function dosage(medication: FamilyMedication): string {
  return [medication.dose, medication.route, medication.frequency].filter(Boolean).join(" · ");
}

export function MedicationTab({ medications, records }: { medications: FamilyMedication[]; records: FamilyMedicationRecord[] }) {
  const notGiven = records.filter((record) => administrationTone(record.status) !== "success").length;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <span className="font-semibold text-ink">Current medication</span>
        </CardHeader>
        <CardBody>
          {medications.length === 0 ? (
            <EmptyState message="No medication is being managed by the care team." />
          ) : (
            <ul className="space-y-4">
              {medications.map((medication) => (
                <li key={medication.id} className="border-b border-line pb-4 last:border-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">
                      {medication.name}
                      {medication.strength && ` ${medication.strength}`}
                    </span>
                    {medication.is_prn && <StatusBadge label="As needed" tone="info" />}
                  </div>
                  {dosage(medication) && <p className="text-sm text-ink">{dosage(medication)}</p>}
                  {medication.schedule.length > 0 && (
                    <p className="text-sm text-inksoft">Given at {medication.schedule.join(", ")}</p>
                  )}
                  {medication.is_prn && medication.prn_instructions && (
                    <p className="text-sm text-inksoft">When needed: {medication.prn_instructions}</p>
                  )}
                  {medication.instructions && <p className="text-sm text-inksoft">{medication.instructions}</p>}
                  {(medication.prescriber || medication.pharmacy) && (
                    <p className="mt-1 text-xs text-inksoft">
                      {[medication.prescriber && `Prescribed by ${medication.prescriber}`, medication.pharmacy && `Pharmacy: ${medication.pharmacy}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold text-ink">Medication given — last 7 days</span>
            {records.length > 0 && (
              <span className="text-sm text-inksoft">
                {notGiven === 0 ? "Every dose given" : `${notGiven} of ${records.length} doses not given`}
              </span>
            )}
          </div>
        </CardHeader>
        <CardBody>
          {records.length === 0 ? (
            <EmptyState message="No doses recorded in the last 7 days." />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {records.map((record) => (
                <li key={record.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <p className="font-medium text-ink">{record.medication_name}</p>
                    <p className="text-xs text-inksoft">
                      {record.scheduled_time ? `${formatDate(record.recorded_at)} · due ${record.scheduled_time}` : formatDateTime(record.recorded_at)}
                    </p>
                  </div>
                  <StatusBadge label={administrationLabel(record)} tone={administrationTone(record.status)} />
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
