<?php

namespace App\Modules\Staff\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Identity\Support\DefaultRoles;
use App\Modules\Identity\Support\RoleAccess;
use App\Modules\Identity\Support\UserAccounts;
use App\Modules\Identity\Support\UserRoles;
use App\Modules\Staff\Http\Requests\StoreStaffRequest;
use App\Modules\Staff\Http\Requests\UpdateStaffRequest;
use App\Modules\Staff\Http\Resources\StaffResource;
use App\Modules\Staff\Models\StaffProfile;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class StaffController extends Controller
{
    /**
     * Deliberately open to every authenticated tenant staff member (not
     * gated by RoleAccess::STAFF_RECORDS) — this list backs carer-assignment
     * and witness-selection dropdowns across the app. StaffResource hides
     * the HR-sensitive fields from anyone outside STAFF_RECORDS instead.
     *
     * The cap was 100 until a tenant with 18 staff started silently losing
     * people off assignment dropdowns that call this with no `per_page` at
     * all (the default was only 15) — those callers want "every staff
     * member", not a paginated page, so the ceiling needs real headroom.
     */
    public function index(Request $request)
    {
        return StaffResource::collection(
            StaffProfile::with('user')
                // Someone switched to a Family Member login keeps their old
                // staff file (inactive), but they aren't staff any more.
                ->whereDoesntHave('user.roles', fn ($q) => $q->where('name', DefaultRoles::FAMILY_MEMBER))
                ->orderByDesc('created_at')
                ->paginate(max(1, min((int) $request->query('per_page', 15), 500)))
        );
    }

    public function store(StoreStaffRequest $request)
    {
        $tenantId = $request->user()->tenant_id;
        $roleNames = $request->validated('roles');
        UserRoles::assertCanGive($request->user(), $roleNames);

        $staff = DB::transaction(function () use ($request, $tenantId, $roleNames) {
            $user = User::create([
                'tenant_id' => $tenantId,
                'name' => $request->validated('name'),
                'email' => $request->validated('email'),
                'password' => $request->validated('password'),
            ]);

            UserRoles::sync($user, $roleNames);

            return StaffProfile::create([
                'tenant_id' => $tenantId,
                'user_id' => $user->id,
                'branch_id' => $request->validated('branch_id'),
                'employee_number' => $request->validated('employee_number'),
                'job_title' => $request->validated('job_title'),
                'employment_start_date' => $request->validated('employment_start_date'),
                'skills' => $request->validated('skills', []),
                'employment_status' => $request->validated('employment_status', 'active'),
                'hourly_rate' => $request->validated('hourly_rate'),
            ]);
        });

        return (new StaffResource($staff->load('user')))
            ->response()
            ->setStatusCode(201);
    }

    public function show(Request $request, StaffProfile $staff)
    {
        abort_unless(
            $request->user()->isPlatformAdmin() || $request->user()->tenant_id === $staff->tenant_id,
            403
        );

        return new StaffResource($staff->load('user'));
    }

    public function update(UpdateStaffRequest $request, StaffProfile $staff)
    {
        abort_unless($request->user()->hasAnyRole(RoleAccess::STAFF_RECORDS), 403);
        abort_unless($request->user()->ownsTenant($staff->tenant_id), 403);

        $staff->update($request->validated());

        return new StaffResource($staff->fresh()->load('user'));
    }

    public function deactivate(Request $request, StaffProfile $staff)
    {
        UserAccounts::authorize($request->user(), $staff->user);
        UserAccounts::deactivate($staff->user);

        return new StaffResource($staff->fresh()->load('user'));
    }

    public function reactivate(Request $request, StaffProfile $staff)
    {
        UserAccounts::authorize($request->user(), $staff->user);
        UserAccounts::reactivate($staff->user);

        return new StaffResource($staff->fresh()->load('user'));
    }

    public function destroy(Request $request, StaffProfile $staff)
    {
        UserAccounts::authorize($request->user(), $staff->user);
        UserAccounts::delete($staff->user);

        return response()->noContent();
    }
}
