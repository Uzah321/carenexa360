<?php

namespace App\Modules\Visits\Models;

use App\Models\User;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Support\Concerns\BelongsToTenant;
use App\Support\Concerns\HasAuditLog;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Collection;

class Visit extends Model
{
    use BelongsToTenant, HasAuditLog, HasFactory;

    public const STATUSES = ['scheduled', 'in_progress', 'completed', 'missed', 'cancelled'];

    public const PRIORITIES = ['low', 'medium', 'high'];

    /** Statuses a visit can still be cancelled from. */
    public const CANCELLABLE_STATUSES = ['scheduled', 'in_progress'];

    /** Most carers a single call can be booked for (double-ups, occasionally triple). */
    public const MAX_CARERS = 4;

    protected $fillable = [
        'tenant_id',
        'service_user_id',
        'carer_id',
        'title',
        'visit_date',
        'start_time',
        'end_time',
        'location',
        'care_tasks',
        'completed_care_tasks',
        'medication_tasks',
        'medication_tasks_completed',
        'required_skills',
        'priority',
        'status',
        'notes',
        'check_in_lat',
        'check_in_lng',
        'check_in_accuracy',
        'check_in_at',
        'check_out_lat',
        'check_out_lng',
        'check_out_accuracy',
        'check_out_at',
        'override_reason',
        'overridden_by',
        'check_out_override_reason',
        'check_out_overridden_by',
        'cancellation_reason',
        'cancellation_notes',
        'cancellation_charge_percent',
        'cancelled_at',
        'cancelled_by',
        'group_key',
        'carers_required',
        'slot',
    ];

    protected function casts(): array
    {
        return [
            'cancellation_charge_percent' => 'integer',
            'cancelled_at' => 'datetime',
            'carers_required' => 'integer',
            'slot' => 'integer',
            'visit_date' => 'date',
            'care_tasks' => 'array',
            'completed_care_tasks' => 'array',
            'required_skills' => 'array',
            'medication_tasks' => 'boolean',
            'medication_tasks_completed' => 'boolean',
            'check_in_at' => 'datetime',
            'check_out_at' => 'datetime',
        ];
    }

    public function serviceUser(): BelongsTo
    {
        return $this->belongsTo(ServiceUser::class);
    }

    public function carer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'carer_id');
    }

    public function overriddenBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'overridden_by');
    }

    public function checkOutOverriddenBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'check_out_overridden_by');
    }

    public function overrideCodes(): HasMany
    {
        return $this->hasMany(VisitOverrideCode::class);
    }

    public function cancelledBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'cancelled_by');
    }

    /**
     * Every slot of the same multi-carer call, this one included. Empty for a
     * single-carer visit (no group_key), so callers should fall back to the
     * visit itself — see groupSlots().
     */
    public function groupVisits(): HasMany
    {
        return $this->hasMany(self::class, 'group_key', 'group_key');
    }

    /**
     * This visit plus the other carers' slots of the same call, ordered by slot.
     *
     * @return Collection<int, self>
     */
    public function groupSlots(): Collection
    {
        if (! $this->group_key) {
            return collect([$this]);
        }

        $slots = $this->relationLoaded('groupVisits')
            ? $this->groupVisits
            : $this->groupVisits()->get();

        return $slots->sortBy('slot')->values();
    }

    public function isChargeableCancellation(): bool
    {
        return $this->status === 'cancelled' && (int) $this->cancellation_charge_percent > 0;
    }
}
