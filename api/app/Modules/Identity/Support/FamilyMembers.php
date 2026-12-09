<?php

namespace App\Modules\Identity\Support;

use App\Models\User;
use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\ServiceUsers\Models\ServiceUserContact;
use App\Modules\Staff\Models\StaffProfile;
use App\Modules\Tracking\Models\DutyPeriod;
use App\Modules\Visits\Models\Visit;
use App\Support\Time\TenantClock;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Family Member logins given from User Roles & Permissions. A family login
 * only ever reaches the family portal, and sees exactly the clients it is
 * linked to through a ServiceUserContact row with its user_id (the same
 * link "Grant Access" on a client's contacts makes). It never holds a staff
 * role as well: the staff-only middleware shuts a Family Member out of every
 * staff endpoint.
 */
class FamilyMembers
{
    /** Does this set of role names make a family login? */
    public static function isFamily(array $roleNames): bool
    {
        return in_array(DefaultRoles::FAMILY_MEMBER, $roleNames, true);
    }

    /**
     * Validation for a `roles` field that may be the Family Member role
     * (alone) or staff roles, plus the clients a family login sees.
     */
    public static function rules(array $input): array
    {
        $family = static::isFamily((array) ($input['roles'] ?? []));

        return [
            'roles' => ['required', 'array', 'min:1', function (string $attribute, mixed $value, \Closure $fail) {
                if (is_array($value) && static::isFamily($value) && count($value) > 1) {
                    $fail('A family login can only have the Family Member role. Staff need their own login.');
                }
            }],
            'roles.*' => ['required', 'string', 'distinct', Rule::in([...DefaultRoles::STAFF_ROLES, DefaultRoles::FAMILY_MEMBER])],
            // Only read for a family login; staff roles ignore it.
            'service_user_ids' => $family ? ['required', 'array', 'min:1'] : ['nullable', 'array'],
            'service_user_ids.*' => ['integer', 'distinct'],
        ];
    }

    /**
     * Links the login to exactly these clients: links each client it isn't
     * already linked to (reusing that client's own contact for this email if
     * there is one, otherwise adding one), and unlinks the rest. An unlinked
     * contact stays on the client's record; it just loses portal access.
     */
    public static function syncClients(User $user, array $serviceUserIds): void
    {
        $ids = array_values(array_unique(array_map('intval', $serviceUserIds)));
        $found = ServiceUser::whereIn('id', $ids)->where('tenant_id', $user->tenant_id)->pluck('id')->all();
        if (count($found) !== count($ids)) {
            throw ValidationException::withMessages(['service_user_ids' => ['One of those clients could not be found.']]);
        }

        ServiceUserContact::where('user_id', $user->id)
            ->whereNotIn('service_user_id', $ids)
            ->update(['user_id' => null]);

        $linked = ServiceUserContact::where('user_id', $user->id)->pluck('service_user_id')->all();

        foreach (array_diff($ids, $linked) as $serviceUserId) {
            $existing = ServiceUserContact::where('service_user_id', $serviceUserId)
                ->whereNull('user_id')
                ->whereRaw('lower(email) = ?', [mb_strtolower($user->email)])
                ->first();

            if ($existing) {
                $existing->update(['user_id' => $user->id]);

                continue;
            }

            ServiceUserContact::create([
                'tenant_id' => $user->tenant_id,
                'service_user_id' => $serviceUserId,
                'user_id' => $user->id,
                'type' => 'family',
                'name' => $user->name,
                'email' => $user->email,
            ]);
        }
    }

    /** Takes away every client link, e.g. when the login is deleted. */
    public static function unlinkAll(User $user): void
    {
        ServiceUserContact::withoutTenantScope()->where('user_id', $user->id)->update(['user_id' => null]);
    }

    /**
     * Visits a staff account still has to do: today's and later visits not
     * yet finished. A family login can't keep them, so they have to go back
     * to the office before the switch.
     */
    public static function upcomingVisits(User $user)
    {
        return Visit::where('carer_id', $user->id)
            ->whereDate('visit_date', '>=', TenantClock::today($user->tenant_id))
            ->whereIn('status', ['scheduled', 'in_progress']);
    }

    /**
     * Turns a staff account into a family login's starting point: no visits
     * of its own, off duty, its staff file kept but inactive (so it can be
     * switched back), and signed out so it comes back to the family portal.
     *
     * Refuses while a visit is under way, and while there are upcoming
     * visits unless the caller has confirmed they should be unassigned.
     */
    public static function leaveStaff(User $user, User $actor, bool $unassignUpcoming): void
    {
        $upcoming = static::upcomingVisits($user)->get();

        if ($upcoming->contains('status', 'in_progress')) {
            abort(422, "{$user->name} is checked in to a visit right now. Switch them once it's finished.");
        }

        if ($upcoming->isNotEmpty() && ! $unassignUpcoming) {
            abort(response()->json([
                'message' => "{$user->name} has {$upcoming->count()} upcoming ".($upcoming->count() === 1 ? 'visit' : 'visits').'. They will be unassigned so you can give them to someone else.',
                'upcoming_visits' => $upcoming->count(),
            ], 409));
        }

        foreach ($upcoming as $visit) {
            $visit->update(['carer_id' => null]);
        }

        DutyPeriod::where('user_id', $user->id)->whereNull('ended_at')->get()->each->update([
            'ended_at' => now(),
            'close_reason' => 'Changed to a family login',
            'closed_by' => $actor->id,
        ]);

        $user->staffProfile?->update(['employment_status' => 'inactive']);

        UserAccounts::endSessions($user);
    }

    /**
     * Turns a family login back into a staff account: no client links, and
     * its staff file back in use (or a new one, if it never had one).
     */
    public static function joinStaff(User $user): void
    {
        static::unlinkAll($user);

        if ($profile = $user->staffProfile) {
            $profile->update(['employment_status' => 'active']);
        } else {
            StaffProfile::create([
                'tenant_id' => $user->tenant_id,
                'user_id' => $user->id,
                'employment_status' => 'active',
            ]);
        }

        UserAccounts::endSessions($user);
    }
}
