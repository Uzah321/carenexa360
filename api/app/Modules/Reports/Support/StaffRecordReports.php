<?php

namespace App\Modules\Reports\Support;

use App\Modules\Identity\Support\DefaultRoles;
use App\Modules\Identity\Support\UserRoles;
use App\Modules\Staff\Models\StaffProfile;
use App\Modules\Training\Models\TrainingRecord;
use App\Support\Time\TenantClock;
use Carbon\CarbonInterface;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;

/**
 * Register-style reports on the staff themselves — every member of staff
 * whose account hasn't been deleted, whatever the date range. Same
 * {title, columns, rows} shape as every other report.
 */
class StaffRecordReports
{
    private const TRAINING_STATUS_LABELS = [
        'valid' => 'valid',
        'no_expiry' => 'valid',
        'expiring_soon' => 'expiring soon',
        'expired' => 'expired',
    ];

    public function __construct(private readonly array $filters) {}

    /** Staff with a live (not deleted) account, by name. */
    private function staff(array $with = []): Collection
    {
        return StaffProfile::with(['user', 'branch', ...$with])
            ->when($this->filters['branch_id'] ?? null, fn ($q, $branchId) => $q->where('branch_id', $branchId))
            ->get()
            ->filter(fn (StaffProfile $sp) => $sp->user !== null)
            ->sortBy(fn (StaffProfile $sp) => mb_strtolower($sp->user->name))
            ->values();
    }

    private function label(?string $value): string
    {
        return $value ? ucfirst(str_replace('_', ' ', $value)) : '—';
    }

    /** Where someone's highest-access role sits in DefaultRoles' order; no role sorts last. */
    private function roleRank(array $roles): int
    {
        $ranks = array_map(fn (string $role) => array_search($role, DefaultRoles::TENANT_ROLES, true), $roles);

        return min([...array_filter($ranks, fn ($rank) => $rank !== false), PHP_INT_MAX]);
    }

    private function lastLogin(StaffProfile $sp): string
    {
        return $sp->user->last_login_at
            ? TenantClock::local($sp->user->tenant_id, $sp->user->last_login_at)->format('Y-m-d H:i')
            : 'Never';
    }

    /**
     * "4 valid, 1 expired" across each course's most recent record — a
     * renewed course counts once, by its renewal.
     */
    private function trainingSummary(Collection $records): string
    {
        if ($records->isEmpty()) {
            return 'None recorded';
        }

        return $records
            ->sortByDesc(fn (TrainingRecord $r) => $r->completed_date?->timestamp ?? 0)
            ->unique('training_course_id')
            ->countBy(fn (TrainingRecord $r) => self::TRAINING_STATUS_LABELS[$r->status] ?? $r->status)
            ->sortBy(fn ($n, $status) => array_search($status, ['valid', 'expiring soon', 'expired'], true))
            ->map(fn ($n, $status) => "{$n} {$status}")
            ->implode(', ');
    }

    /** Everything held about each member of staff, one row each. */
    public function carerDetail(): array
    {
        $staff = $this->staff();
        $training = TrainingRecord::whereIn('user_id', $staff->pluck('user_id'))->get()->groupBy('user_id');

        return [
            'title' => 'Carer Detail Report',
            'columns' => [
                ['key' => 'name', 'label' => 'Name'],
                ['key' => 'employee_number', 'label' => 'Employee No.'],
                ['key' => 'job_title', 'label' => 'Job Title'],
                ['key' => 'branch', 'label' => 'Branch'],
                ['key' => 'start_date', 'label' => 'Start Date'],
                ['key' => 'length_of_service', 'label' => 'Length of Service'],
                ['key' => 'employment_status', 'label' => 'Employment Status'],
                ['key' => 'email', 'label' => 'Email'],
                ['key' => 'skills', 'label' => 'Skills'],
                ['key' => 'training', 'label' => 'Training'],
                ['key' => 'last_login', 'label' => 'Last Login'],
            ],
            'rows' => $staff->map(fn (StaffProfile $sp) => [
                'name' => $sp->user->name,
                'employee_number' => $sp->employee_number ?: '—',
                'job_title' => $sp->job_title ?: '—',
                'branch' => $sp->branch->name ?? '—',
                'start_date' => $sp->employment_start_date?->toDateString() ?? '—',
                'length_of_service' => $sp->employment_start_date && $sp->employment_start_date->isPast()
                    ? $sp->employment_start_date->diffForHumans(syntax: CarbonInterface::DIFF_ABSOLUTE, parts: 2)
                    : '—',
                'employment_status' => $this->label($sp->employment_status),
                'email' => $sp->user->email,
                'skills' => implode(', ', $sp->skills ?? []) ?: '—',
                'training' => $this->trainingSummary($training->get($sp->user_id, collect())),
                'last_login' => $this->lastLogin($sp),
            ]),
        ];
    }

    /**
     * Each member of staff's access roles in the system, alongside their job
     * title — grouped by role, highest access first.
     */
    public function carerRoles(): array
    {
        $rows = $this->staff(['user.roles'])
            ->map(fn (StaffProfile $sp) => [
                'role' => implode(', ', UserRoles::sorted($sp->user->roles->pluck('name'))) ?: 'No role',
                'rank' => $this->roleRank($sp->user->roles->pluck('name')->all()),
                'name' => $sp->user->name,
                'job_title' => $sp->job_title ?: '—',
                'branch' => $sp->branch->name ?? '—',
                'employment_status' => $this->label($sp->employment_status),
                'account' => $this->label($sp->user->status),
                'two_step' => $sp->user->mfa_enabled_at ? 'On' : 'Off',
                'last_login' => $this->lastLogin($sp),
            ])
            ->sortBy([
                fn ($a, $b) => $a['rank'] <=> $b['rank'],
                fn ($a, $b) => strcasecmp($a['role'], $b['role']),
                fn ($a, $b) => strcasecmp($a['name'], $b['name']),
            ])
            ->map(fn (array $row) => Arr::except($row, 'rank'))
            ->values();

        return [
            'title' => 'Carer Role Report',
            'columns' => [
                ['key' => 'role', 'label' => 'System Role'],
                ['key' => 'name', 'label' => 'Name'],
                ['key' => 'job_title', 'label' => 'Job Title'],
                ['key' => 'branch', 'label' => 'Branch'],
                ['key' => 'employment_status', 'label' => 'Employment Status'],
                ['key' => 'account', 'label' => 'Account'],
                ['key' => 'two_step', 'label' => 'Two-Step Login'],
                ['key' => 'last_login', 'label' => 'Last Login'],
            ],
            'rows' => $rows,
        ];
    }
}
