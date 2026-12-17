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
            // The address in parts, as a postcode lookup fills it in. The
            // existing `address` stays the one everything reads, and is
            // rebuilt from these whenever they change (ServiceUser::booted).
            $table->string('address_line_1')->nullable()->after('address');
            $table->string('address_line_2')->nullable()->after('address_line_1');
            $table->string('town', 100)->nullable()->after('address_line_2');
            $table->string('county', 100)->nullable()->after('town');
            $table->string('postcode', 12)->nullable()->after('county');

            // Who recorded the resuscitation decision and when, and the form
            // that supports it. Kept apart on purpose: a decision can be on
            // record with its paperwork still missing.
            $table->timestamp('resuscitation_recorded_at')->nullable()->after('resuscitation_notes');
            $table->foreignId('resuscitation_recorded_by')->nullable()->after('resuscitation_recorded_at')
                ->constrained('users')->nullOnDelete();
            $table->foreignId('dnacpr_document_id')->nullable()->after('resuscitation_recorded_by')
                ->constrained('documents')->nullOnDelete();
        });

        // Clients already marked DNACPR whose form was uploaded on the
        // Documents tab: link the latest one, so it isn't asked for again.
        DB::statement("
            UPDATE service_users SET dnacpr_document_id = (
                SELECT MAX(documents.id) FROM documents
                WHERE documents.documentable_type = 'service_user'
                    AND documents.documentable_id = service_users.id
                    AND documents.category = 'DNACPR / ReSPECT'
            )
            WHERE resuscitation_status = 'dnacpr'
        ");
    }

    public function down(): void
    {
        Schema::table('service_users', function (Blueprint $table) {
            $table->dropConstrainedForeignId('dnacpr_document_id');
            $table->dropConstrainedForeignId('resuscitation_recorded_by');
            $table->dropColumn([
                'resuscitation_recorded_at',
                'address_line_1',
                'address_line_2',
                'town',
                'county',
                'postcode',
            ]);
        });
    }
};
