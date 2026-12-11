<?php

namespace App\Modules\ServiceUsers\Models;

use App\Models\User;
use App\Support\Concerns\BelongsToTenant;
use App\Support\Concerns\HasAuditLog;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ServiceUserContact extends Model
{
    use BelongsToTenant, HasAuditLog, HasFactory;

    public const TYPES = [
        'emergency_contact',
        'next_of_kin',
        'family',
        'friend',
        'gp',
        'pharmacy',
        'social_worker',
        'district_nurse',
        'healthcare_professional',
        'legal_representative',
        'other',
    ];

    public const LASTING_POWERS_OF_ATTORNEY = ['health_and_welfare', 'property_and_financial', 'both'];

    protected $fillable = [
        'tenant_id',
        'service_user_id',
        'user_id',
        'type',
        'name',
        'relationship',
        'organisation',
        'phone',
        'mobile',
        'email',
        'address',
        'notes',
        'is_emergency_contact',
        'is_key_holder',
        'lasting_power_of_attorney',
    ];

    protected function casts(): array
    {
        return [
            'is_emergency_contact' => 'boolean',
            'is_key_holder' => 'boolean',
        ];
    }

    /** Whoever should be called in an emergency: marked as such, or by type. */
    public function scopeEmergency($query)
    {
        return $query->where(fn ($q) => $q
            ->where('is_emergency_contact', true)
            ->orWhereIn('type', ['emergency_contact', 'next_of_kin']));
    }

    public function serviceUser(): BelongsTo
    {
        return $this->belongsTo(ServiceUser::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
