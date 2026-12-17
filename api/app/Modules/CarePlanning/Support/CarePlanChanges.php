<?php

namespace App\Modules\CarePlanning\Support;

use App\Modules\CarePlanning\Models\CarePlan;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;

/**
 * What one version of a care plan changed from the version before it, in
 * words. Worked out from the versions themselves rather than noted on save,
 * so it covers every version there has ever been.
 */
class CarePlanChanges
{
    private const SECTION_FIELDS = [
        'identified_need' => 'identified need',
        'risk' => 'risk level',
        'goal' => 'goal',
        'intervention' => 'interventions',
        'equipment' => 'equipment',
        'frequency' => 'frequency',
        'responsible_staff_id' => 'responsible staff',
        'start_date' => 'start date',
        'review_date' => 'review date',
        'status' => 'status',
        'notes' => 'notes',
    ];

    private const RISK_FIELDS = [
        'area' => 'area', 'risk_type' => 'type', 'details' => 'details', 'triggers' => 'triggers',
        'persons_at_risk' => 'people at risk', 'harm_description' => 'harm', 'likelihood' => 'likelihood',
        'severity' => 'severity', 'existing_controls' => 'controls', 'further_actions' => 'further actions',
        'residual_likelihood' => 'residual likelihood', 'residual_severity' => 'residual severity',
        'target_likelihood' => 'target likelihood', 'target_severity' => 'target severity',
        'contingency_plan_required' => 'contingency plan', 'contingency_plan' => 'contingency plan',
        'action_owner_id' => 'action owner', 'action_due_date' => 'action due date', 'review_date' => 'review date',
        'medication_details' => 'medication details',
    ];

    /**
     * @param  CarePlan|null  $previous  Null for the client's first plan.
     * @return list<string>
     */
    public static function between(?CarePlan $previous, CarePlan $current): array
    {
        if (! $previous) {
            return [];
        }

        $changes = [
            ...self::compare(
                $previous->sections,
                $current->sections,
                self::SECTION_FIELDS,
                fn (Model $section) => ucfirst(str_replace('_', ' ', $section->area)),
            ),
            ...self::compare(
                $previous->riskAssessments,
                $current->riskAssessments,
                self::RISK_FIELDS,
                fn (Model $risk) => ($risk->type === 'medication' ? 'medication risk' : 'risk')." \"{$risk->hazard}\"",
            ),
        ];

        // Loose on purpose: the same answers in a different order are the same.
        if (($previous->home_care_plan ?? []) != ($current->home_care_plan ?? [])) {
            $changes[] = 'Updated the home care plan';
        }
        if ((string) $previous->notes !== (string) $current->notes) {
            $changes[] = 'Updated the notes';
        }

        return $changes;
    }

    /** Pairs entries up by what they're called, in order, then compares each pair. */
    private static function compare(Collection $before, Collection $after, array $fields, callable $name): array
    {
        $before = $before->sortBy('id')->groupBy($name);
        $after = $after->sortBy('id')->groupBy($name);
        $changes = [];

        foreach ($before->keys()->merge($after->keys())->unique() as $key) {
            $old = $before->get($key)?->values() ?? collect();
            $new = $after->get($key)?->values() ?? collect();

            for ($i = 0; $i < max($old->count(), $new->count()); $i++) {
                if (! isset($old[$i])) {
                    $changes[] = "Added {$key}";
                } elseif (! isset($new[$i])) {
                    $changes[] = "Removed {$key}";
                } elseif ($changed = self::changedFields($old[$i], $new[$i], $fields)) {
                    $changes[] = "Changed {$key}: ".implode(', ', $changed);
                }
            }
        }

        return $changes;
    }

    private static function changedFields(Model $old, Model $new, array $fields): array
    {
        $changed = array_filter(
            $fields,
            // "" and null both mean blank; dates compare by day.
            fn (string $field) => self::comparable($old->{$field}) != self::comparable($new->{$field}),
            ARRAY_FILTER_USE_KEY,
        );

        return array_values(array_unique($changed));
    }

    private static function comparable(mixed $value): mixed
    {
        return match (true) {
            $value instanceof \DateTimeInterface => $value->format('Y-m-d'),
            is_array($value) => array_filter($value, fn ($item) => $item !== null && $item !== ''),
            is_bool($value) => $value ? 'yes' : '',
            default => (string) $value,
        };
    }
}
