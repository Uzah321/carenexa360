<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * The client's Notes tab becomes Communication: an entry can be typed as
     * well as recorded, so a recording is no longer required.
     */
    public function up(): void
    {
        Schema::table('care_notes', function (Blueprint $table) {
            $table->string('audio_path')->nullable()->change();
            $table->text('body')->nullable()->after('caption');
            // Phone call, email, message from family…
            $table->string('category', 50)->nullable()->after('author_id');
        });
    }

    public function down(): void
    {
        Schema::table('care_notes', function (Blueprint $table) {
            $table->dropColumn(['body', 'category']);
        });
    }
};
