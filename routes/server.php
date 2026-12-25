<?php

declare(strict_types=1);

use BotStudio\SetupController;
use BotStudio\StudioController;
use BotStudio\ToolsController;
use Illuminate\Support\Facades\Route;

// /api/client/servers/{server}/extensions/botstudio. The panel lets every person of a server through: each action checks its own right.
Route::controller(StudioController::class)->group(function (): void {
    Route::get('/', 'show');
    Route::get('/here', 'here');
    Route::get('/live', 'live')->middleware('throttle:60,1,botstudio-live');
    Route::put('/settings', 'save')->middleware('throttle:30,1,botstudio-settings');
});

Route::controller(SetupController::class)->group(function (): void {
    Route::put('/token', 'token')->middleware('throttle:10,1,botstudio-token');
    Route::delete('/token', 'forget')->middleware('throttle:10,1,botstudio-forget');
    Route::post('/look', 'look')->middleware('throttle:10,1,botstudio-look');
    Route::post('/profile', 'profile')->middleware('throttle:10,1,botstudio-profile');
    Route::post('/base', 'base')->middleware('throttle:6,1,botstudio-base');
    Route::post('/leaks', 'leaks')->middleware('throttle:6,1,botstudio-leaks');
    Route::post('/leaks/move', 'move')->middleware('throttle:6,1,botstudio-move');
});

Route::controller(ToolsController::class)->group(function (): void {
    Route::get('/commands', 'commands')->middleware('throttle:20,1,botstudio-commands');
    Route::post('/commands', 'publish')->middleware('throttle:6,1,botstudio-publish');
    Route::post('/ask', 'ask')->middleware('throttle:40,1,botstudio-ask');
    Route::get('/ask/{id}', 'answer')->where('id', '[0-9a-f]{16}')->middleware('throttle:200,1,botstudio-answer');
    Route::get('/data', 'data')->middleware('throttle:30,1,botstudio-data');
    Route::get('/data/{name}', 'file')->where('name', '[A-Za-z0-9_.-]{1,65}')->middleware('throttle:30,1,botstudio-file');
    Route::get('/examples', 'examples')->middleware('throttle:20,1,botstudio-examples');
    Route::post('/examples', 'take')->middleware('throttle:10,1,botstudio-take');
});
