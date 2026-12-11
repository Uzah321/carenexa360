<?php

namespace App\Modules\Consent\Models;

use App\Models\User;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Support\Concerns\BelongsToTenant;
use App\Support\Concerns\HasAuditLog;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class MentalCapacityAssessment extends Model
{
    use BelongsToTenant, HasAuditLog;

    protected $table = 'mca_assessments';

    public const OUTCOMES = ['has_capacity', 'lacks_capacity'];

    /** Stage 2 of the test: all four must be met for the person to have capacity. */
    public const FUNCTIONAL_TEST = ['understands', 'retains', 'weighs', 'communicates'];

    protected $fillable = [
        'tenant_id',
        'service_user_id',
        'decision',
        'assessed_on',
        'assessor_name',
        'impairment',
        'impairment_details',
        'understands',
        'retains',
        'weighs',
        'communicates',
        'support_given',
        'outcome',
        'best_interests_decision',
        'people_consulted',
        'review_date',
        'notes',
        'recorded_by',
    ];

    protected function casts(): array
    {
        return [
            'assessed_on' => 'date',
            'review_date' => 'date',
            'impairment' => 'boolean',
            'understands' => 'boolean',
            'retains' => 'boolean',
            'weighs' => 'boolean',
            'communicates' => 'boolean',
        ];
    }

    /**
     * The Act presumes capacity: without an impairment (stage 1) the person
     * has capacity; with one, they lack it only if they can't do one or more
     * of the four things in stage 2.
     */
    public static function outcomeFor(array $answers): string
    {
        if (! ($answers['impairment'] ?? false)) {
            return 'has_capacity';
        }

        foreach (self::FUNCTIONAL_TEST as $ability) {
            if (($answers[$ability] ?? null) === false) {
                return 'lacks_capacity';
            }
        }

        return 'has_capacity';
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
