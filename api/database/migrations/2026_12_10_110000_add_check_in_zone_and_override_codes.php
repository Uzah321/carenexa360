<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('service_users', function (Blueprint $table) {
            // How close to the client's pin a carer must be to check in or
            // out. Null falls back to the organisation's geofence setting.
            $table->unsignedSmallInteger('geofence_radius_meters')->nullable()->after('longitude');
        });

        Schema::table('visits', function (Blueprint $table) {
            // override_reason / overridden_by record a check-in made outside
            // the zone; these record the same for check-out.
            $table->text('check_out_override_reason')->nullable()->after('overridden_by');
            $table->foreignId('check_out_overridden_by')->nullable()->after('check_out_override_reason')
                ->constrained('users')->nullOnDelete();
        });

        // A one-visit code the office reads to a carer who is at the client's
        // home but can't check in or out there — no signal, or GPS placing
        // them down the road. Only its hash is stored.
        Schema::create('visit_override_codes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('visit_id')->constrained()->cascadeOnDelete();
            $table->string('code_hash');
            // Why the office issued it, e.g. "No signal at the property".
            $table->text('reason');
            $table->foreignId('issued_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('expires_at');
            $table->timestamp('check_in_used_at')->nullable();
            $table->timestamp('check_out_used_at')->nullable();
            // Wrong guesses; the code stops working after a handful.
            $table->unsignedSmallInteger('failed_attempts')->default(0);
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();

            $table->index(['tenant_id', 'visit_id']);
        });

        DB::statement('ALTER TABLE visit_override_codes ENABLE ROW LEVEL SECURITY');
        DB::statement('ALTER TABLE visit_override_codes FORCE ROW LEVEL SECURITY');
        DB::statement("
            CREATE POLICY tenant_isolation ON visit_override_codes
            USING (
                current_setting('app.current_tenant_id', true) IS NULL
                OR current_setting('app.current_tenant_id', true) = ''
                OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::bigint
            )
        ");
    }

    public function down(): void
    {
        Schema::dropIfExists('visit_override_codes');

        Schema::table('visits', function (Blueprint $table) {
            $table->dropConstrainedForeignId('check_out_overridden_by');
            $table->dropColumn('check_out_override_reason');
        });

        Schema::table('service_users', function (Blueprint $table) {
            $table->dropColumn('geofence_radius_meters');
        });
    }
};
