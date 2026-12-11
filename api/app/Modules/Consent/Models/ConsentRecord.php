<?php

namespace App\Modules\Consent\Models;

use App\Models\User;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Support\Concerns\BelongsToTenant;
use App\Support\Concerns\HasAuditLog;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ConsentRecord extends Model
{
    use BelongsToTenant, HasAuditLog;

    public const TYPES = [
        'care_and_support',
        'personal_care',
        'medication',
        'information_sharing',
        'photographs',
        'key_safe_and_entry',
        'finances',
        'other',
    ];

    /** best_interests: decided for a client who lacks capacity, under the MCA. */
    public const DECISIONS = ['given', 'refused', 'withdrawn', 'best_interests'];

    public const GIVEN_BY = ['client', 'lpa_attorney', 'court_deputy', 'best_interests_decision_maker', 'other'];

    protected $fillable = [
        'tenant_id',
        'service_user_id',
        'consent_type',
        'description',
        'decision',
        'given_by',
        'given_by_name',
        'decision_date',
        'review_date',
        'notes',
        'recorded_by',
    ];

    protected function casts(): array
    {
        return [
            'decision_date' => 'date',
            'review_date' => 'date',
        ];
    }

    public function serviceUser(): BelongsTo
    {
        return $this->belongsTo(ServiceUser::class);
    }

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
