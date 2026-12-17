import { useState } from "react";
import { Button, Drawer, StatusBadge } from "../../../design-system";
import { formatDate, formatDateTime } from "../../../lib/preferences";
import type { CarePlan, ServiceUser } from "../../../lib/types";
import { downloadCarePlanWord, printCarePlan } from "../../care-planning/carePlanExport";
import { CarePlanSectionDetail } from "./CarePlanSectionDetail";
import { HomeCarePlanView } from "./HomeCarePlanPanel";
import { RiskAssessmentList } from "./RiskAssessmentPanels";

/** Every version of the plan: when, by whom, what it changed, and the plan as it stood. */
export function CarePlanHistory({ plans, serviceUser }: { plans: CarePlan[]; serviceUser: ServiceUser }) {
  const [viewing, setViewing] = useState<CarePlan | null>(null);

  return (
    <>
      <ol className="space-y-2">
        {plans.map((plan) => (
          <li key={plan.id} className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-line bg-white px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">Version {plan.version}</span>
                {plan.status === "active" && <StatusBadge label="Current" tone="success" />}
                <span className="text-sm text-inksoft">Effective from {formatDate(plan.effective_from)}</span>
              </p>
              <p className="mt-0.5 text-sm text-inksoft">
                Saved {formatDateTime(plan.created_at)}
                {plan.created_by_name ? ` by ${plan.created_by_name}` : ""}
              </p>
              <ChangeList changes={plan.changes ?? []} isFirst={plan.version === 1} />
            </div>
            <Button variant="secondary" className="px-3 py-1.5" onClick={() => setViewing(plan)}>
              View
            </Button>
          </li>
        ))}
      </ol>

      <Drawer isOpen={viewing !== null} onClose={() => setViewing(null)} title={`Care Plan, version ${viewing?.version ?? ""}`} size="wide">
        {viewing && <VersionView plan={viewing} serviceUser={serviceUser} />}
      </Drawer>
    </>
  );
}

function ChangeList({ changes, isFirst }: { changes: string[]; isFirst: boolean }) {
  if (changes.length === 0) {
    return <p className="mt-1.5 text-sm text-ink">{isFirst ? "First version" : "Saved with nothing changed"}</p>;
  }
  return (
    <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm text-ink">
      {changes.map((change) => (
        <li key={change}>{change}</li>
      ))}
    </ul>
  );
}

function VersionView({ plan, serviceUser }: { plan: CarePlan; serviceUser: ServiceUser }) {
  const risks = plan.risk_assessments ?? [];
  const nothing = () => undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-inksoft">
          {plan.status === "active" ? "The current version." : "An earlier version, kept exactly as it was saved."} Saved {formatDateTime(plan.created_at)}
          {plan.created_by_name ? ` by ${plan.created_by_name}` : ""}.
        </p>
        <div className="flex gap-2">
          <Button variant="secondary" className="px-3 py-1.5" onClick={() => printCarePlan(plan, serviceUser, { kind: "full" })}>
            Print / PDF
          </Button>
          <Button variant="secondary" className="px-3 py-1.5" onClick={() => downloadCarePlanWord(plan, serviceUser, { kind: "full" })}>
            Download Word
          </Button>
        </div>
      </div>
      {plan.notes && <p className="rounded-lg bg-paper px-3 py-2 text-sm whitespace-pre-line text-ink">{plan.notes}</p>}
      {plan.sections.map((section) => (
        <CarePlanSectionDetail key={section.id} section={section} />
      ))}
      {plan.home_care_plan && (
        <HomeCarePlanView plan={plan.home_care_plan} riskCount={risks.length} canManage={false} onEdit={nothing} onViewRisks={nothing} />
      )}
      {(["general", "medication"] as const)
        .filter((type) => risks.some((risk) => risk.type === type))
        .map((type) => (
          <RiskAssessmentList key={type} type={type} assessments={risks} canManage={false} onAdd={nothing} onEdit={nothing} onRemove={nothing} />
        ))}
    </div>
  );
}
