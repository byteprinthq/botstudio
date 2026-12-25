<?php

declare(strict_types=1);

namespace BotStudio;

use Pterodactyl\Facades\Extensions;
use Pterodactyl\Services\Extensions\ExtensionSettingDefinition as Setting;

/** What the owner of the panel decides. Only these addresses are ever asked with a token. */
final class Rules
{
    public const array DEFAULTS = [
        'api' => 'https://api.zrzur.com', 'events' => 'wss://events.zrzur.com', 'app' => 'https://zrzur.com',
        'portal' => 'https://developers.zrzur.com', 'private_origins' => '',
    ];

    public static function get(string $key): string
    {
        $value = trim((string) (Extensions::settings('botstudio')->get($key, self::DEFAULTS[$key]) ?? ''));

        return rtrim($value === '' ? self::DEFAULTS[$key] : $value, '/');
    }

    /** @return list<Setting> */
    public static function form(): array
    {
        $make = fn (string $key, array $rules): Setting => Setting::make($key, $key, self::DEFAULTS[$key], $rules)
            ->label((string) trans("ext-botstudio::settings.$key"))->help((string) trans("ext-botstudio::settings.{$key}_help"));

        return [
            $make('api', ['nullable', 'string', 'max:200', 'regex:~^https?://[^\s/?#@]+(/[^\s?#]*)?$~i']),
            $make('events', ['nullable', 'string', 'max:200', 'regex:~^wss?://[^\s/?#@"\']+(/[^\s?#"\']*)?$~i']),
            $make('app', ['nullable', 'string', 'max:200', 'regex:~^https?://[^\s/?#@]+(/[^\s?#]*)?$~i']),
            $make('portal', ['nullable', 'string', 'max:200', 'regex:~^https?://[^\s/?#@]+(/[^\s?#]*)?$~i']),
            $make('private_origins', ['nullable', 'string', 'max:500']),
        ];
    }
}
