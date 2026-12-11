<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * What the client's "My Essential Information" profile holds, so the
     * Overview tab and the printable profile come from one record instead
     * of a separately kept document.
     */
    public function up(): void
    {
        Schema::table('service_users', function (Blueprint $table) {
            // Stored on the private disk; served through the API.
            $table->string('photo_path')->nullable()->after('last_name');

            // Personal information.
            $table->string('pronouns', 50)->nullable()->after('gender');
            $table->string('ethnicity', 100)->nullable()->after('pronouns');
            $table->string('interpreter_needs')->nullable()->after('language');
            $table->string('religious_background')->nullable()->after('interpreter_needs');
            $table->text('living_arrangements')->nullable()->after('address');

            // Care pathway — communication, nutrition and mobility already
            // exist as communication_needs, dietary_needs and mobility_notes.
            $table->text('sensory_cognition_needs')->nullable()->after('communication_needs');
            $table->text('personal_care_needs')->nullable()->after('sensory_cognition_needs');

            // How medication is supported. The medications themselves and
            // every dose given stay in the medications tables.
            $table->text('medication_storage')->nullable();
            $table->text('medication_how_taken')->nullable();
            $table->text('medication_support')->nullable();
            $table->text('medication_frequency')->nullable();

            // About the client's visits.
            $table->text('carer_preferences')->nullable();
            $table->text('visit_pattern')->nullable();
            $table->unsignedTinyInteger('carers_per_visit')->nullable();
            $table->text('carers_per_visit_notes')->nullable();
            $table->json('immediate_risks')->nullable();
        });

        Schema::table('service_user_contacts', function (Blueprint $table) {
            $table->string('organisation')->nullable()->after('relationship');
            $table->string('mobile', 50)->nullable()->after('phone');
            // Someone to call in an emergency, whatever else they are to the
            // client — a next of kin, a neighbour, a friend.
            $table->boolean('is_emergency_contact')->default(false)->after('type');
            $table->boolean('is_key_holder')->default(false)->after('is_emergency_contact');
            // health_and_welfare, property_and_financial or both.
            $table->string('lasting_power_of_attorney')->nullable()->after('is_key_holder');
        });
    }

    public function down(): void
    {
        Schema::table('service_user_contacts', function (Blueprint $table) {
            $table->dropColumn(['organisation', 'mobile', 'is_emergency_contact', 'is_key_holder', 'lasting_power_of_attorney']);
        });

        Schema::table('service_users', function (Blueprint $table) {
            $table->dropColumn([
                'photo_path',
                'pronouns',
                'ethnicity',
                'interpreter_needs',
                'religious_background',
                'living_arrangements',
                'sensory_cognition_needs',
                'personal_care_needs',
                'medication_storage',
                'medication_how_taken',
                'medication_support',
                'medication_frequency',
                'carer_preferences',
                'visit_pattern',
                'carers_per_visit',
                'carers_per_visit_notes',
                'immediate_risks',
            ]);
        });
    }
};
