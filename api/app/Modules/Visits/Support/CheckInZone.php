<?php

namespace App\Modules\Visits\Support;

use App\Modules\Organization\Models\Tenant;
use App\Modules\ServiceUsers\Models\ServiceUser;

/**
 * How close to a client's pin a carer must be to check in or out: the
 * client's own check-in zone if one is set, otherwise the organisation's
 * geofence setting.
 */
class CheckInZone
{
    public const DEFAULT_RADIUS_METERS = 100;

    /** A client's zone can be set anywhere in this range (metres). */
    public const MIN_RADIUS_METERS = 10;

    public const MAX_RADIUS_METERS = 2000;

    /**
     * @param  ?int  $tenantRadius  the organisation's setting when the caller
     *                              already has it (reports looping over many
     *                              visits), so it isn't looked up each time
     */
    public static function radiusFor(ServiceUser $serviceUser, ?int $tenantRadius = null): int
    {
        if ($serviceUser->geofence_radius_meters) {
            return (int) $serviceUser->geofence_radius_meters;
        }

        return $tenantRadius ?? self::tenantRadius((int) $serviceUser->tenant_id);
    }

    public static function tenantRadius(int $tenantId): int
    {
        return (int) (Tenant::find($tenantId)?->setting('geofence_radius_meters') ?? self::DEFAULT_RADIUS_METERS);
    }
}
