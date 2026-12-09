<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * The demo data seeder stored single-number readings (blood glucose, oxygen
 * saturation, temperature) as {"reading": n}, but the app records and reads
 * them as {"value": n}, so those readings showed as "undefined" in the
 * staff app and the family portal. Moves the number to the right key; a
 * reading that already has "value" is left alone, so this is safe to rerun.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('observations')
            ->whereIn('type', ['blood_glucose', 'oxygen_saturation', 'temperature'])
            ->whereRaw("jsonb_exists(value, 'reading')")
            ->whereRaw("NOT jsonb_exists(value, 'value')")
            ->update(['value' => DB::raw("(value - 'reading') || jsonb_build_object('value', value->'reading')")]);
    }

    public function down(): void
    {
        // Not reversed: {"reading": n} was never a shape the app could read.
    }
};
