<?php

declare(strict_types=1);

namespace BotStudio;

use Illuminate\Translation\FileLoader;
use Pterodactyl\Extensions\ExtensionProvider;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;
use Pterodactyl\Services\Extensions\ExtensionSettingsDefinition;

final class BotStudioProvider extends ExtensionProvider
{
    public function boot(): void
    {
        Named::orStop($this->id(), $this->extensionPath());
        $this->loadExtensionTranslations();
        $this->loadExtensionMigrations();
        // The activity log of the panel only reads its own language files. This adds ours: resources/activity/<language>/activity.php.
        $loader = $this->app->make('translator')->getLoader();
        if ($loader instanceof FileLoader) {
            $loader->addPath($this->extensionPath('resources', 'activity'));
        }
        $rights = [];
        foreach (Rights::ALL as $key) {
            $rights[$key] = (string) trans("ext-botstudio::settings.right_$key");
        }
        $this->registerPermissions((string) trans('ext-botstudio::settings.rights'), $rights);
        $this->registerSettings(new ExtensionSettingsDefinition($this->settings(), Rules::form()));
        // Only for our own addresses: routes nobody asks for make every page of the panel slower.
        if (OwnRoutes::needed($this->id())) {
            $this->registerApiRoutes();
        }
        // The menu of every server asks this: it goes along with the panel's own answer.
        Along::with($this->id(), fn (User $user, Server $server): array => ['show' => Bot::fits($server)]);
    }
}
