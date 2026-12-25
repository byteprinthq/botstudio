<?php

declare(strict_types=1);

namespace BotStudio;

/** data/live.json, which the bot writes. It comes from the server, where a person can write anything: every value is checked before the browser gets it. */
final class Live
{
    /** @return array<string, mixed>|null */
    public static function read(Machine $machine): ?array
    {
        $all = json_decode((string) $machine->read('data/live.json', 2 * 1024 * 1024), true, 16);
        if (! is_array($all) || ! is_int($all['at'] ?? null)) {
            return null;
        }
        $text = fn (mixed $value, int $most = 200): string => is_string($value) ? mb_substr(Leaks::hide(mb_scrub($value)), 0, $most) : '';
        $number = fn (mixed $value): int => is_int($value) || is_float($value) ? max(0, (int) min($value, 1e15)) : 0;
        $list = fn (mixed $value, int $most): array => is_array($value) ? array_slice(array_values($value), 0, $most) : [];
        $id = fn (mixed $value): string => is_string($value) && preg_match('/^[0-9A-Z]{26}$/D', $value) ? $value : '';
        $names = fn (mixed $value, int $most, bool $role = false): array => array_values(array_filter(array_map(
            fn (mixed $one): ?array => is_array($one) && $id($one['id'] ?? null) !== ''
                ? ['id' => $one['id'], 'name' => $text($one['name'] ?? '', 100)] + ($role ? ['can' => ($one['can'] ?? false) === true] : []) : null,
            $list($value, $most),
        )));
        $words = fn (mixed $value, int $most): array => array_values(array_filter(array_map(fn (mixed $one): string => is_string($one) && preg_match('/^\w{1,40}$/D', $one) ? $one : '', $list($value, $most))));
        $numbers = is_array($all['numbers'] ?? null) ? $all['numbers'] : [];

        return [
            'at' => $number($all['at']),
            'began' => $number($all['began'] ?? 0),
            'stopped' => ($all['stopped'] ?? false) === true,
            'ping' => $number($all['ping'] ?? 0),
            'modules' => $words($all['modules'] ?? [], 60),
            'asleep' => array_values(array_filter(array_map(fn (mixed $one): ?array => is_array($one) ? ['id' => $text($one['id'] ?? '', 40), 'intents' => $words($one['intents'] ?? [], 5)] : null, $list($all['asleep'] ?? [], 60)))),
            'numbers' => array_map($number, array_intersect_key($numbers, array_flip(['answers', 'requests', 'limits', 'reconnects', 'average', 'slowest']))),
            'minutes' => array_map($number, $list($all['minutes'] ?? [], 60)),
            'count' => $number($all['count'] ?? 0),
            'errors' => array_values(array_filter(array_map(fn (mixed $one): ?array => is_array($one) ? [
                'kind' => $text($one['kind'] ?? 'code', 20), 'text' => $text($one['text'] ?? '', 400), 'detail' => $text($one['detail'] ?? '', 200),
                'file' => $text($one['file'] ?? '', 200), 'line' => $number($one['line'] ?? 0), 'at' => $number($one['at'] ?? 0), 'times' => $number($one['times'] ?? 1),
            ] : null, $list($all['errors'] ?? [], 25)))),
            'servers' => array_values(array_filter(array_map(fn (mixed $one): ?array => is_array($one) && $id($one['id'] ?? null) !== '' ? [
                'id' => $one['id'], 'name' => $text($one['name'] ?? '', 100), 'members' => $number($one['members'] ?? 0), 'missing' => $words($one['missing'] ?? [], 60),
                'rooms' => $names($one['rooms'] ?? [], 300), 'groups' => $names($one['groups'] ?? [], 50), 'roles' => $names($one['roles'] ?? [], 200, true),
            ] : null, $list($all['servers'] ?? [], 100)))),
        ];
    }
}
