<?php

namespace App\Modules\Visits\Models;

use App\Models\User;
use App\Support\Concerns\BelongsToTenant;
use App\Support\Concerns\HasAuditLog;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Hash;

/**
 * A code the office reads out to a carer who is at the client's home but
 * can't check in or out there. It belongs to one visit, works for that
 * visit's check-in and check-out until it expires, and stops working after
 * a few wrong guesses.
 */
class VisitOverrideCode extends Model
{
    use BelongsToTenant, HasAuditLog;

    public const VALID_FOR_MINUTES = 120;

    public const MAX_FAILED_ATTEMPTS = 5;

    public const CODE_LENGTH = 6;

    protected $fillable = [
        'tenant_id',
        'visit_id',
        'code_hash',
        'reason',
        'issued_by',
        'expires_at',
        'check_in_used_at',
        'check_out_used_at',
        'failed_attempts',
        'revoked_at',
    ];

    protected $hidden = ['code_hash'];

    protected function casts(): array
    {
        return [
            'expires_at' => 'datetime',
            'check_in_used_at' => 'datetime',
            'check_out_used_at' => 'datetime',
            'revoked_at' => 'datetime',
            'failed_attempts' => 'integer',
        ];
    }

    /** Read by HasAuditLog: the hash never goes into the audit log. */
    public function getAuditExceptAttribute(): array
    {
        return [...static::$auditExcept, 'code_hash'];
    }

    public function visit(): BelongsTo
    {
        return $this->belongsTo(Visit::class);
    }

    public function issuer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'issued_by');
    }

    public function scopeUsable(Builder $query): Builder
    {
        return $query->whereNull('revoked_at')
            ->where('expires_at', '>', now())
            ->where('failed_attempts', '<', self::MAX_FAILED_ATTEMPTS);
    }

    public function matches(string $code): bool
    {
        return Hash::check($code, $this->code_hash);
    }

    /** A fresh numeric code, zero-padded so it's always the same length. */
    public static function generate(): string
    {
        return str_pad((string) random_int(0, 10 ** self::CODE_LENGTH - 1), self::CODE_LENGTH, '0', STR_PAD_LEFT);
    }
}
