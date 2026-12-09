import type { ReactNode } from "react";
import { Card, CardBody, CardHeader, EmptyState, RichTextView } from "../../../design-system";
import { formatDate } from "../../../lib/preferences";
import { END_OF_LIFE_AREAS, NEED_AREAS, SUMMARIES } from "../../care-planning/homeCarePlan";
import { label } from "../format";
import type { FamilyCarePlan, FamilyServiceUser } from "../types";

const ABOUT_FIELDS: { key: keyof FamilyServiceUser; title: string }[] = [
  { key: "preferred_routines", title: "Daily routine" },
  { key: "communication_needs", title: "Communication" },
  { key: "dietary_needs", title: "Food and drink" },
  { key: "mobility_notes", title: "Getting around" },
  { key: "cultural_preferences", title: "Culture" },
  { key: "religious_requirements", title: "Faith" },
];

function Field({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-inksoft">{title}</dt>
      <dd className="mt-0.5 whitespace-pre-line text-sm text-ink">{children}</dd>
    </div>
  );
}

/** The Home Care Plan: goals, then each area of support in the care team's words. */
function NarrativePlan({ plan }: { plan: NonNullable<FamilyCarePlan["home_care_plan"]> }) {
  const areas = [...NEED_AREAS, ...END_OF_LIFE_AREAS].filter((area) => plan.needs?.[area.key]?.details);
  const summaries = SUMMARIES.filter((summary) => plan.summaries?.[summary.key]);
  const hasGoals = Boolean(plan.desired_outcomes || plan.goals_and_outcomes);

  if (!hasGoals && areas.length === 0 && summaries.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <span className="font-semibold text-ink">How we support them</span>
      </CardHeader>
      <CardBody>
        <div className="space-y-5">
          {hasGoals && (
            <section>
              <h3 className="mb-1 font-semibold text-ink">Goals</h3>
              {plan.desired_outcomes && <p className="text-sm text-ink">{plan.desired_outcomes}</p>}
              <RichTextView value={plan.goals_and_outcomes} className="mt-1" />
            </section>
          )}
          {summaries.length > 0 && (
            <section>
              <h3 className="mb-1 font-semibold text-ink">At a glance</h3>
              <ul className="list-disc space-y-0.5 pl-5 text-sm text-ink">
                {summaries.map((summary) => (
                  <li key={summary.key}>{plan.summaries?.[summary.key]}</li>
                ))}
              </ul>
            </section>
          )}
          {areas.map((area) => (
            <section key={area.key} className="border-t border-line pt-4">
              <h3 className="mb-1 font-semibold text-ink">{area.title}</h3>
              <RichTextView value={plan.needs?.[area.key]?.details} />
            </section>
          ))}
        </div>
      </CardBody>
    </Card>
  );
}

export function CarePlanTab({ serviceUser, carePlan }: { serviceUser: FamilyServiceUser; carePlan: FamilyCarePlan | null }) {
  const about = ABOUT_FIELDS.filter(({ key }) => serviceUser[key]);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <span className="font-semibold text-ink">About {serviceUser.preferred_name ?? serviceUser.first_name}</span>
        </CardHeader>
        <CardBody>
          {about.length === 0 && !serviceUser.language ? (
            <p className="text-sm text-inksoft">The care team hasn't recorded preferences yet.</p>
          ) : (
            <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {serviceUser.language && <Field title="Language">{serviceUser.language}</Field>}
              {about.map(({ key, title }) => (
                <Field key={key} title={title}>
                  {String(serviceUser[key])}
                </Field>
              ))}
            </dl>
          )}
          {carePlan?.home_care_plan?.about_me && (
            <div className="mt-4 border-t border-line pt-4">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-inksoft">In their own words</h3>
              <RichTextView value={carePlan.home_care_plan.about_me} />
            </div>
          )}
        </CardBody>
      </Card>

      {carePlan?.home_care_plan && <NarrativePlan plan={carePlan.home_care_plan} />}

      {carePlan === null ? (
        <EmptyState message="There's no active care plan yet. The care team will share it here once it's agreed." />
      ) : carePlan.sections.length === 0 && carePlan.home_care_plan ? null : (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold text-ink">Care plan</span>
              <span className="text-sm text-inksoft">
                Version {carePlan.version}
                {carePlan.effective_from && ` · in place since ${formatDate(carePlan.effective_from)}`}
              </span>
            </div>
          </CardHeader>
          <CardBody>
            {carePlan.sections.length === 0 ? (
              <p className="text-sm text-inksoft">No areas of care recorded yet.</p>
            ) : (
              <ul className="space-y-5">
                {carePlan.sections.map((section) => (
                  <li key={section.id} className="border-b border-line pb-5 last:border-0 last:pb-0">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold text-ink">{label(section.area)}</h3>
                      {section.status === "met" && <span className="text-xs font-medium text-lime">Goal met</span>}
                    </div>
                    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                      {section.identified_need && <Field title="What's needed">{section.identified_need}</Field>}
                      {section.goal && <Field title="The goal">{section.goal}</Field>}
                      {section.intervention && <Field title="How we help">{section.intervention}</Field>}
                      {section.frequency && <Field title="How often">{section.frequency}</Field>}
                      {section.review_date && <Field title="Next review">{formatDate(section.review_date)}</Field>}
                    </dl>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
