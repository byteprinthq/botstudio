<?php

declare(strict_types=1);

namespace BotStudio;

/** The commands in the code of the bot against those that Zrzur knows. */
final class Commands
{
    public const string FILE = 'data/commands.json';

    private const int MOST = 200;

    /** What the bot wrote down at its last start. @return list<array{from: string, json: array<string, mixed>}>|null */
    public static function inCode(Machine $machine): ?array
    {
        $all = json_decode((string) $machine->read(self::FILE, 1024 * 1024), true, 32);
        if (! is_array($all['commands'] ?? null)) {
            return null;
        }
        $found = array_filter($all['commands'], fn (mixed $one): bool => is_array($one) && is_array($one['json'] ?? null) && is_string($one['json']['name'] ?? null) && $one['json']['name'] !== '');

        return array_map(fn (array $one): array => ['from' => is_string($one['from'] ?? null) ? mb_substr($one['from'], 0, 60) : '', 'json' => self::full($one['json'])], array_slice(array_values($found), 0, self::MOST));
    }

    /**
     * @param  list<array{from: string, json: array<string, mixed>}>  $code
     * @param  list<array<string, mixed>>  $known
     * @return list<array{name: string, type: string, from: string, about: string, options: int, rights: bool, state: string}>
     */
    public static function compare(array $code, array $known): array
    {
        $key = fn (array $json): string => ($json['type'] ?? 'ChatInput').':'.$json['name'];
        $there = array_column(array_map(fn (array $json): array => [$key($json), $json], array_filter($known, fn (mixed $one): bool => is_array($one) && is_string($one['name'] ?? null))), 1, 0);
        $lines = [];
        foreach ($code as ['from' => $from, 'json' => $json]) {
            $other = $there[$key($json)] ?? null;
            $lines[] = self::line($json, $from, $other === null ? 'new' : (self::flat($json) === self::flat($other) ? 'same' : 'changed'));
            unset($there[$key($json)]);
        }
        foreach ($there as $json) {
            $lines[] = self::line($json, '', 'gone');
        }

        return $lines;
    }

    /** What was looked at is what is sent: the page gives this back. @param list<array{from: string, json: array<string, mixed>}> $code */
    public static function mark(array $code): string
    {
        return hash('xxh128', (string) json_encode(array_column($code, 'json')));
    }

    /** @param array<string, mixed> $json */
    private static function line(array $json, string $from, string $state): array
    {
        return [
            'name' => mb_substr($json['name'], 0, 64), 'type' => is_string($json['type'] ?? null) ? $json['type'] : 'ChatInput', 'from' => $from, 'about' => is_string($json['description'] ?? null) ? mb_substr($json['description'], 0, 200) : '',
            'options' => is_array($json['options'] ?? null) ? count($json['options']) : 0, 'rights' => ($json['default_member_permissions'] ?? null) !== null, 'state' => $state,
        ];
    }

    /** Without what is empty: read by PHP, an empty "{}" would go to Zrzur as "[]", and Zrzur refuses that. */
    private static function full(array $one): array
    {
        $one = array_map(fn (mixed $part): mixed => is_array($part) ? self::full($part) : $part, $one);

        return array_is_list($one) ? $one : array_filter($one, fn (mixed $part): bool => $part !== []);
    }

    /** Zrzur fills in what was left out. Without that, and in one order, the same command is the same text. */
    private static function flat(mixed $one, bool $top = true): mixed
    {
        if (is_int($one) || is_float($one)) {
            return (float) $one;
        }
        if (! is_array($one)) {
            return $one;
        }
        if ($top) {
            unset($one['_id'], $one['application_id'], $one['server_id'], $one['version']);
            if (($one['type'] ?? '') === 'ChatInput') {
                unset($one['type']);
            }
        }
        $one = array_map(fn (mixed $part): mixed => self::flat($part, false), $one);
        $one = array_filter($one, fn (mixed $part): bool => ! in_array($part, [null, false, '', []], true));
        if (! array_is_list($one)) {
            ksort($one);
        }

        return $one;
    }
}
