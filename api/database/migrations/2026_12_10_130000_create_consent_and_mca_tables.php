<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Each consent decision about the client's care: what it covers,
        // whether it was given, refused or withdrawn, and who gave it.
        Schema::create('consent_records', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('service_user_id')->constrained()->cascadeOnDelete();
            $table->string('consent_type');
            $table->text('description')->nullable();
            $table->string('decision');
            $table->string('given_by');
            $table->string('given_by_name')->nullable();
            $table->date('decision_date');
            $table->date('review_date')->nullable();
            $table->text('notes')->nullable();
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['tenant_id', 'service_user_id']);
        });

        // A Mental Capacity Act assessment of one specific decision: the
        // two-stage test, its outcome, and the best-interests decision when
        // the client lacks capacity for it.
        Schema::create('mca_assessments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('service_user_id')->constrained()->cascadeOnDelete();
            $table->text('decision');
            $table->date('assessed_on');
            $table->string('assessor_name');
            // Stage 1: an impairment of, or disturbance in, the mind or brain.
            $table->boolean('impairment');
            $table->text('impairment_details')->nullable();
            // Stage 2: can they understand, retain, weigh up and communicate?
            $table->boolean('understands')->nullable();
            $table->boolean('retains')->nullable();
            $table->boolean('weighs')->nullable();
            $table->boolean('communicates')->nullable();
            $table->text('support_given')->nullable();
            // has_capacity or lacks_capacity — worked out from the answers.
            $table->string('outcome');
            $table->text('best_interests_decision')->nullable();
            $table->text('people_consulted')->nullable();
            $table->date('review_date')->nullable();
            $table->text('notes')->nullable();
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['tenant_id', 'service_user_id']);
        });

        foreach (['consent_records', 'mca_assessments'] as $table) {
            DB::statement("ALTER TABLE {$table} ENABLE ROW LEVEL SECURITY");
            DB::statement("ALTER TABLE {$table} FORCE ROW LEVEL SECURITY");
            DB::statement("
                CREATE POLICY tenant_isolation ON {$table}
                USING (
                    current_setting('app.current_tenant_id', true) IS NULL
                    OR current_setting('app.current_tenant_id', true) = ''
                    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::bigint
                )
            ");
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('mca_assessments');
        Schema::dropIfExists('consent_records');
    }
};
