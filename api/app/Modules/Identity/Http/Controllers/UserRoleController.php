<?php

namespace App\Modules\Identity\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Identity\Http\Requests\StoreUserRequest;
use App\Modules\Identity\Http\Requests\UpdateUserRoleRequest;
use App\Modules\Identity\Http\Resources\UserRoleResource;
use App\Modules\Identity\Support\DefaultRoles;
use App\Modules\Identity\Support\FamilyMembers;
use App\Modules\Identity\Support\RoleAccess;
use App\Modules\Identity\Support\UserAccounts;
use App\Modules\Identity\Support\UserRoles;
use App\Modules\Staff\Models\StaffProfile;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class UserRoleController extends Controller
{
    public function index(Request $request)
    {
        abort_unless($request->user()->hasAnyRole(RoleAccess::ADMINISTRATION), 403);

        // Staff and Family Member logins alike, so relatives' logins can be
        // seen, given clients, deactivated and deleted here too.
        $users = User::with(['roles', 'staffProfile', 'portalContacts.serviceUser'])
            ->orderBy('name')
            ->get();

        return UserRoleResource::collection($users);
    }

    public function store(StoreUserRequest $request)
    {
        $tenantId = $request->user()->tenant_id;
        $roleNames = $request->validated('roles');

        $isFamily = FamilyMembers::isFamily($roleNames);

        $user = DB::transaction(function () use ($request, $tenantId, $roleNames, $isFamily) {
            $user = User::create([
                'tenant_id' => $tenantId,
                'name' => $request->validated('name'),
                'email' => $request->validated('email'),
                'password' => $request->validated('password'),
            ]);

            UserRoles::sync($user, $roleNames);

            // A family login sees only the clients it's linked to, and is
            // never staff, so it gets no staff file.
            if ($isFamily) {
                FamilyMembers::syncClients($user, $request->validated('service_user_ids'));

                return $user;
            }

            // Every "who can this be assigned to" list in the app (Schedule,
            // visit reassignment, witness selection, the Staff directory
            // itself) reads from StaffProfile, not User+role directly — a
            // user created here without one is invisible everywhere despite
            // having a real role, which is exactly what happened before this
            // fix.
            StaffProfile::create([
                'tenant_id' => $tenantId,
                'user_id' => $user->id,
                'employment_status' => 'active',
            ]);

            return $user;
        });

        // The role email describes staff access, so relatives don't get it;
        // the office gives them their sign-in details, as with Grant Access.
        if (! $isFamily) {
            UserRoles::announce($user, $roleNames, true);
        }

        return (new UserRoleResource($user->load(['roles', 'staffProfile', 'portalContacts.serviceUser'])))
            ->response()
            ->setStatusCode(201);
    }

    public function update(UpdateUserRoleRequest $request, User $user)
    {
        // Nobody changes their own roles: an Administrator who removed their
        // own would have no way back. So a tenant always keeps at least the
        // Administrator making the change.
        abort_if($request->user()->is($user), 422, 'You cannot change your own roles.');

        $roleNames = $request->validated('roles');
        $toFamily = FamilyMembers::isFamily($roleNames);
        $wasFamily = $user->hasRole(DefaultRoles::FAMILY_MEMBER);

        $added = DB::transaction(function () use ($request, $user, $roleNames, $toFamily, $wasFamily) {
            if ($toFamily && ! $wasFamily) {
                FamilyMembers::leaveStaff($user, $request->user(), $request->boolean('unassign_upcoming'));
            } elseif (! $toFamily && $wasFamily) {
                FamilyMembers::joinStaff($user);
            }

            $added = UserRoles::sync($user, $roleNames);

            if ($toFamily) {
                FamilyMembers::syncClients($user, $request->validated('service_user_ids'));
            }

            return $added;
        });

        if (! $toFamily) {
            UserRoles::announce($user, $added, false);
        }

        return new UserRoleResource($user->fresh()->load(['roles', 'staffProfile', 'portalContacts.serviceUser']));
    }

    public function deactivate(Request $request, User $user)
    {
        UserAccounts::authorize($request->user(), $user);
        UserAccounts::deactivate($user);

        return new UserRoleResource($user->fresh()->load(['roles', 'staffProfile']));
    }

    public function reactivate(Request $request, User $user)
    {
        UserAccounts::authorize($request->user(), $user);
        UserAccounts::reactivate($user);

        return new UserRoleResource($user->fresh()->load(['roles', 'staffProfile']));
    }

    public function destroy(Request $request, User $user)
    {
        UserAccounts::authorize($request->user(), $user);
        UserAccounts::delete($user);

        return response()->noContent();
    }
}
