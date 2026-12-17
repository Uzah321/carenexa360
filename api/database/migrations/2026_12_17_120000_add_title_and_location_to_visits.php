<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('visits', function (Blueprint $table) {
            // What kind of visit it is ("Personal care", "Welfare check"…).
            $table->string('title')->nullable()->after('carer_id');
            // Only when it isn't at the client's home, e.g. a clinic.
            $table->string('location')->nullable()->after('end_time');

            // The client's own calendar reads by client and date.
            $table->index(['service_user_id', 'visit_date']);
        });
    }

    public function down(): void
    {
        Schema::table('visits', function (Blueprint $table) {
            $table->dropIndex(['service_user_id', 'visit_date']);
            $table->dropColumn(['title', 'location']);
        });
    }
};
