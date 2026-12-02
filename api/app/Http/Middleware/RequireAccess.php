<?php

namespace App\Http\Middleware;

use App\Modules\Identity\Support\RoleAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * `access:SERVICE_USERS` lets a request through only for the roles in that
 * RoleAccess list. For guarding a whole group of routes at once, where
 * repeating the check in every controller would make one easy to miss.
 */
class RequireAccess
{
    public function handle(Request $request, Closure $next, string $area): Response
    {
        $roles = constant(RoleAccess::class.'::'.$area);

        abort_unless($request->user()?->hasAnyRole($roles), 403);

        return $next($request);
    }
}
