<?php

namespace App\Modules\CareNotes\Models;

use App\Models\User;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\Visits\Models\Visit;
use App\Support\Concerns\BelongsToTenant;
use App\Support\Concerns\HasAuditLog;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CareNote extends Model
{
    use BelongsToTenant, HasAuditLog, HasFactory;

    /** What kind of communication an entry records. */
    public const CATEGORIES = [
        'general',
        'phone_call',
        'email',
        'message_from_family',
        'professional_contact',
        'handover',
    ];

    protected $fillable = [
        'tenant_id',
        'service_user_id',
        'visit_id',
        'author_id',
        'category',
        'caption',
        'body',
        'audio_path',
        'mime_type',
        'size',
        'duration_seconds',
    ];

    /** "Voice note" or "Written note" — for reports. */
    public function kindLabel(): string
    {
        return $this->audio_path ? 'Voice note' : 'Written note';
    }

    /** The entry's text for reports: what was typed, else the caption. */
    public function summaryText(): ?string
    {
        $text = $this->body ?: $this->caption;

        return $text ?: ($this->audio_path ? '(voice recording)' : null);
    }

    public function serviceUser(): BelongsTo
    {
        return $this->belongsTo(ServiceUser::class);
    }

    public function visit(): BelongsTo
    {
        return $this->belongsTo(Visit::class);
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'author_id');
    }
}
