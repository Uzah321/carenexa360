<?php

namespace App\Modules\RiskAssessments\Models;

use App\Models\User;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Support\Concerns\BelongsToTenant;
use App\Support\Concerns\HasAuditLog;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * A risk assessment on a client's own Risk Assessment tab. Not to be
 * confused with AssessmentResponse (a filled-in assessment template) or
 * CarePlanRiskAssessment (a risk inside one version of a care plan).
 *
 * This row is the current state of the structured fields. Every save also
 * writes a RiskAssessmentVersion, which is where the written report lives.
 */
class RiskAssessment extends Model
{
    use BelongsToTenant, HasAuditLog;

    protected $fillable = [
        'tenant_id',
        'service_user_id',
        'risk_name',
        'risk_triggers',
        'risk_management',
        'version',
        'created_by',
        'updated_by',
        'archived_at',
    ];

    protected function casts(): array
    {
        return [
            'version' => 'integer',
            'archived_at' => 'datetime',
        ];
    }

    public function serviceUser(): BelongsTo
    {
        return $this->belongsTo(ServiceUser::class);
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function updatedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }

    public function versions(): HasMany
    {
        return $this->hasMany(RiskAssessmentVersion::class);
    }

    public function currentVersion(): HasOne
    {
        return $this->hasOne(RiskAssessmentVersion::class)->latestOfMany('version');
    }
}
