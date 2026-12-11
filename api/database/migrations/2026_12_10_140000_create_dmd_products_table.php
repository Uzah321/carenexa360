<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * The NHS Dictionary of Medicines and Devices (dm+d), loaded by
     * `php artisan dmd:import` from the NHSBSA release on TRUD. National
     * reference data, the same for every organisation, so not tenant-scoped.
     */
    public function up(): void
    {
        Schema::create('dmd_products', function (Blueprint $table) {
            $table->id();
            // The product's dm+d (SNOMED CT) identifier: VPID or APID.
            $table->string('dmd_id', 20)->unique();
            // vmp: the generic product ("Paracetamol 500mg tablets");
            // amp: a supplier's product of it ("Panadol 500mg tablets").
            $table->string('type', 3);
            $table->string('name');
            // For an AMP, its name with the supplier, as dm+d describes it.
            $table->string('description')->nullable();
            // For an AMP, the VMP it is an instance of.
            $table->string('vmp_id', 20)->nullable();
            $table->timestamps();

            $table->index('name');
        });

        Schema::table('medications', function (Blueprint $table) {
            // Set when the medicine was picked from dm+d.
            $table->string('dmd_code', 20)->nullable()->after('name');
        });
    }

    public function down(): void
    {
        Schema::table('medications', function (Blueprint $table) {
            $table->dropColumn('dmd_code');
        });

        Schema::dropIfExists('dmd_products');
    }
};
