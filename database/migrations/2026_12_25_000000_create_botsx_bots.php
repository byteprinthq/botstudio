<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('botsx_bots', function (Blueprint $table): void {
            $table->unsignedInteger('server_id')->primary();
            $table->char('bot_id', 26)->index();
            $table->string('name', 64);
            $table->mediumText('avatar')->nullable();
            $table->timestamps();
            $table->foreign('server_id')->references('id')->on('servers')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('botsx_bots');
    }
};
