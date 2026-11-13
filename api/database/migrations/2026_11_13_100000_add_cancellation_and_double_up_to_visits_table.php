<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('visits', function (Blueprint $table) {
            // Why a visit was cancelled, and whether the client is still billed
            // for it: some local-authority-funded calls remain chargeable when
            // cancelled at short notice. 0 = no charge.
            $table->string('cancellation_reason')->nullable();
            $table->text('cancellation_notes')->nullable();
            $table->unsignedTinyInteger('cancellation_charge_percent')->nullable();
            $table->timestamp('cancelled_at')->nullable();
            $table->foreignId('cancelled_by')->nullable()->constrained('users')->nullOnDelete();

            // A call that needs more than one carer is stored as one visit row
            // per carer ("slot"), all sharing a group_key. Each slot keeps its
            // own carer, check-in/out and checklist, so payroll, billing and
            // GPS verification keep working per carer.
            $table->uuid('group_key')->nullable()->index();
            $table->unsignedTinyInteger('carers_required')->default(1);
            $table->unsignedTinyInteger('slot')->default(1);
        });

        Schema::table('incidents', function (Blueprint $table) {
            // Set when a carer flags a concern from inside a visit.
            $table->foreignId('visit_id')->nullable()->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('incidents', function (Blueprint $table) {
            $table->dropConstrainedForeignId('visit_id');
        });

        Schema::table('visits', function (Blueprint $table) {
            $table->dropConstrainedForeignId('cancelled_by');
            $table->dropIndex(['group_key']);
            $table->dropColumn([
                'cancellation_reason',
                'cancellation_notes',
                'cancellation_charge_percent',
                'cancelled_at',
                'group_key',
                'carers_required',
                'slot',
            ]);
        });
    }
};
