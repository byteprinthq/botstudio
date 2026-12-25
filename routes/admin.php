<?php

declare(strict_types=1);

use BotStudio\EggController;
use Illuminate\Support\Facades\Route;

// /api/admin/extensions/botstudio: administrators only, the panel sees to it.
Route::controller(EggController::class)->where(['kind' => 'javascript|python'])->group(function (): void {
    Route::get('/eggs', 'show')->middleware('throttle:60,1,botstudio-eggs');
    Route::post('/eggs/{kind}', 'add')->middleware('throttle:10,1,botstudio-egg-add');
    Route::put('/eggs/{kind}', 'renew')->middleware('throttle:10,1,botstudio-egg-renew');
});
