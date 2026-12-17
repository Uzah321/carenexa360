import { Card, CardBody, CardHeader, RowActionsMenu, StatusBadge } from "../../../design-system";
import { todayIso } from "../../../lib/dates";
import { CARE_PLAN_RISK_LEVELS, type CarePlanRiskLevel, type CarePlanSection } from "../../../lib/types";

const RISK_TONE: Record<CarePlanRiskLevel, "danger" | "warning" | "success"> = {
  high: "danger",
  medium: "warning",
  low: "success",
};

export function RiskBadge({ risk }: { risk: string | null }) {
  if (!risk || !(CARE_PLAN_RISK_LEVELS as readonly string[]).includes(risk)) {
    return <StatusBadge label="Not assessed" tone="neutral" />;
  }
  return <StatusBadge label={risk.toUpperCase()} tone={RISK_TONE[risk as CarePlanRiskLevel]} />;
}

export function areaLabel(area: string) {
  return area.replaceAll("_", " ");
}

export function daysUntil(dateIso: string): number {
  const ms = new Date(`${dateIso}T00:00:00`).getTime() - new Date(`${todayIso()}T00:00:00`).getTime();
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

export interface SectionActionsProps {
  canManage: boolean;
  canRemove: boolean;
  onEdit: () => void;
  onRemove: () => void;
}

export function sectionActions({ canManage, canRemove, onEdit, onRemove }: SectionActionsProps) {
  if (!canManage) return [];
  return [
    { label: "Edit section", onClick: onEdit },
    { label: "Remove section", onClick: onRemove, tone: "danger" as const, disabled: !canRemove },
  ];
}

/** One area of the care plan in full. Without `actions` it's read-only. */
export function CarePlanSectionDetail({ section, actions }: { section: CarePlanSection; actions?: SectionActionsProps }) {
  const interventionLines = section.intervention.split("\n").map((l) => l.trim()).filter(Boolean);

  return (
    <Card className="print-avoid-break">
      <CardHeader>
        <div className="flex items-center justify-between">
          <span className="font-display text-base font-bold text-ink">{areaLabel(section.area)}</span>
          <div className="flex items-center gap-2">
            <RiskBadge risk={section.risk} />
            {actions && <RowActionsMenu actions={sectionActions(actions)} label={`${areaLabel(section.area)} actions`} />}
          </div>
        </div>
      </CardHeader>
      <CardBody>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-inksoft">Identified Need</h4>
            <p className="text-sm text-ink">{section.identified_need}</p>
          </div>
          <div>
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-inksoft">Desired Outcome</h4>
            <p className="text-sm text-ink">{section.goal}</p>
          </div>
        </div>

        <div className="mt-5">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-inksoft">Interventions</h4>
          <ul className="space-y-1.5">
            {interventionLines.map((line, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-ink">
                <span className="mt-0.5 text-lime">✓</span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>

        {section.equipment && (
          <div className="mt-5">
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-inksoft">Equipment</h4>
            <p className="text-sm text-ink">{section.equipment}</p>
          </div>
        )}

        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4">
          <div>
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-inksoft">Frequency</h4>
            <p className="text-sm text-ink">{section.frequency ?? "—"}</p>
          </div>
          <div>
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-inksoft">Responsible</h4>
            <p className="text-sm text-ink">{section.responsible_staff_name ?? "—"}</p>
          </div>
          <div>
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-inksoft">Effective From</h4>
            <p className="text-sm text-ink">{section.start_date ?? "—"}</p>
          </div>
          <div>
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-inksoft">Next Review</h4>
            <p className={`text-sm ${section.review_date && daysUntil(section.review_date) < 0 ? "font-semibold text-coral" : "text-ink"}`}>
              {section.review_date ?? "—"}
            </p>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
