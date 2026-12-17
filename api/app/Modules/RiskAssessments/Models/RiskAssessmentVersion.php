<?php

namespace App\Modules\RiskAssessments\Models;

use App\Models\User;
use App\Support\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A risk assessment as it stood after one save. Written once and never
 * changed, so it is its own audit trail.
 */
class RiskAssessmentVersion extends Model
{
    use BelongsToTenant;

    /** What a version holds, and what each is called in the list of changes. */
    public const CONTENT = [
        'risk_name' => 'risk name',
        'risk_triggers' => 'risk triggers',
        'risk_management' => 'risk management',
        'report' => 'written report',
    ];

    protected $fillable = [
        'tenant_id',
        'risk_assessment_id',
        'version',
        'risk_name',
        'risk_triggers',
        'risk_management',
        'report',
        'saved_by',
    ];

    protected function casts(): array
    {
        return ['version' => 'integer'];
    }

    public function riskAssessment(): BelongsTo
    {
        return $this->belongsTo(RiskAssessment::class);
    }

    public function savedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'saved_by');
    }

    /**
     * What this save changed from the one before it, by name.
     *
     * @return list<string>
     */
    public function changedFrom(?self $previous): array
    {
        if (! $previous) {
            return [];
        }

        return array_values(array_filter(
            self::CONTENT,
            fn (string $field) => (string) $this->{$field} !== (string) $previous->{$field},
            ARRAY_FILTER_USE_KEY,
        ));
    }
}
