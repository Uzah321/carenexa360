<?php

namespace App\Modules\Incidents\Models;

use App\Models\User;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\Visits\Models\Visit;
use App\Support\Concerns\BelongsToTenant;
use App\Support\Concerns\HasAuditLog;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Incident extends Model
{
    use BelongsToTenant, HasAuditLog, HasFactory;

    public const TYPES = [
        'accident',
        'behavioural',
        'concern',
        'fall',
        'incident',
        'medication_error',
        'near_miss',
        'safeguarding',
        'injury',
        'missing_person',
        'property_damage',
        'staff_injury',
        'infection',
        'hospital_admission',
        'other',
    ];

    /**
     * The categories a carer picks from when flagging something to a manager
     * during a call — the short list care staff recognise, in their order.
     */
    public const CARER_CATEGORIES = [
        'accident',
        'behavioural',
        'concern',
        'fall',
        'incident',
        'medication_error',
        'near_miss',
        'safeguarding',
    ];

    /** Who is emailed when a carer flags a concern from a visit. */
    public const CONCERN_ALERT_ROLES = ['Organization Admin', 'Branch Manager', 'Care Manager'];

    public const SEVERITIES = ['low', 'medium', 'high', 'critical'];

    public const STATUSES = ['reported', 'investigating', 'corrective_action', 'reviewed', 'closed'];

    protected $fillable = [
        'tenant_id',
        'service_user_id',
        'type',
        'severity',
        'description',
        'immediate_action',
        'status',
        'reported_by',
        'assigned_to',
        'investigation_notes',
        'corrective_actions',
        'reviewed_by',
        'reviewed_at',
        'closed_at',
        'archived_at',
        'visit_id',
    ];

    protected function casts(): array
    {
        return [
            'reviewed_at' => 'datetime',
            'closed_at' => 'datetime',
            'archived_at' => 'datetime',
        ];
    }

    public function serviceUser(): BelongsTo
    {
        return $this->belongsTo(ServiceUser::class);
    }

    public function reportedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reported_by');
    }

    public function visit(): BelongsTo
    {
        return $this->belongsTo(Visit::class);
    }

    public function assignedTo(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    public function reviewedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }
}
