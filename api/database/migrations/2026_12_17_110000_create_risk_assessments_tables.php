<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A client's risk assessments, kept apart from both the template-based
        // assessments and the risks inside a care plan. This row holds the
        // current structured fields; the written report and every earlier
        // state are in risk_assessment_versions.
        Schema::create('risk_assessments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('service_user_id')->constrained()->cascadeOnDelete();
            $table->string('risk_name');
            $table->text('risk_triggers');
            $table->text('risk_management');
            $table->unsignedInteger('version')->default(1);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();

            $table->index(['tenant_id', 'service_user_id']);
        });

        // One row per save, the current state included. Never edited.
        Schema::create('risk_assessment_versions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('risk_assessment_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('version');
            $table->string('risk_name');
            $table->text('risk_triggers');
            $table->text('risk_management');
            // The written report, as sanitised HTML (RichText::sanitizeDocument).
            $table->text('report')->nullable();
            $table->foreignId('saved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['risk_assessment_id', 'version']);
        });

        foreach (['risk_assessments', 'risk_assessment_versions'] as $table) {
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
        Schema::dropIfExists('risk_assessment_versions');
        Schema::dropIfExists('risk_assessments');
    }
};
