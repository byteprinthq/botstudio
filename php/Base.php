<?php

declare(strict_types=1);

namespace BotStudio;

/** The bot that comes with Bot Studio: is it on the server, how old is it, and putting it there without taking anything away. */
final class Base
{
    /** Our own list of what the base brought, with the sum of each file: so a later version knows what a person has changed. */
    public const string LIST = 'lib/base.json';

    private const array NAMES = ['npm-package.json' => 'package.json', 'dot-gitignore' => '.gitignore'];

    /** ours: with modules; python: the small one; empty: nothing yet; own: somebody's own code */
    public static function kind(Machine $machine): string
    {
        $root = $machine->list();
        $has = fn (string $name): bool => ($root[$name]['file'] ?? false) === true;

        return match (true) {
            $has('index.js') && $machine->at('lib/bot.js') !== null => 'ours',
            $has('zrzur.py') && $has('bot.py') => 'python',
            $has('index.js') || $has('package.json') || $has('bot.py') || $has('requirements.txt') => 'own',
            default => 'empty',
        };
    }

    /** Can this server run it at all? The start line of its egg has to be one for Node.js. */
    public static function runs(string $image): bool
    {
        return preg_match('~(?:nodejs|node)[_:](\d+)~i', $image, $found) === 1 && (int) $found[1] >= 22;
    }

    public static function version(): int
    {
        return (int) (json_decode((string) file_get_contents(self::folder().self::LIST), true)['version'] ?? 0);
    }

    /** @return array{version: int, files: array<string, string>} */
    private static function there(Machine $machine): array
    {
        $list = json_decode((string) $machine->read(self::LIST, 64 * 1024), true);

        return ['version' => (int) ($list['version'] ?? 0), 'files' => is_array($list['files'] ?? null) ? array_filter($list['files'], is_string(...)) : []];
    }

    public static function old(Machine $machine): bool
    {
        return self::there($machine)['version'] < self::version();
    }

    /** @return list<string> files of somebody's own that were set aside, under their new names */
    public static function put(Machine $machine): array
    {
        $kind = self::kind($machine);
        if ($kind === 'ours') {
            return self::renew($machine);
        }
        $aside = $new = [];
        foreach (self::files() as $path => $data) {
            $found = $machine->at($path);
            if ($found !== null) {
                if (! $found['file']) {
                    throw new Refused('folder_in_way', 422, ['path' => $path]);
                }
                if (in_array($path, [Settings::FILE, '.gitignore', 'README.md'], true)) {
                    continue;
                }
                $before = $machine->read($path) ?? throw new Refused('file_large', 422, ['path' => $path]);
                if ($before === $data) {
                    continue;
                }
                $name = $path.'.before-'.gmdate('Ymd-His');
                $new[$name] = ['data' => $before, 'mode' => 0644];
                $aside[] = $name;
            }
            $new[$path] = ['data' => $data, 'mode' => 0644];
        }
        self::bring($machine, $new);

        return $aside;
    }

    /** A newer base: only files that are still as they came. @return list<string> what a person changed and so stayed */
    private static function renew(Machine $machine): array
    {
        $before = self::there($machine)['files'];
        $kept = $new = [];
        foreach (self::files() as $path => $data) {
            $now = $machine->at($path) === null ? null : $machine->read($path);
            if ($now === $data) {
                continue;
            }
            $ours = $now === null || ($before[$path] ?? null) === hash('sha256', $now);
            // The first command is an example; whoever threw it away does not want it back.
            if ($now === null && (str_starts_with($path, 'commands/') || $path === 'README.md')) {
                continue;
            }
            if (! $ours && $path !== self::LIST) {
                if ($path !== Settings::FILE) {
                    $kept[] = $path;
                }
                continue;
            }
            $new[$path] = ['data' => $data, 'mode' => 0644];
        }
        self::bring($machine, $new);

        return $kept;
    }

    /**
     * The list comes last: cut off in the middle, the server still counts as old, and the next press brings the rest.
     *
     * @param  array<string, array{data: string, mode: int}>  $new
     */
    private static function bring(Machine $machine, array $new): void
    {
        $list = array_intersect_key($new, [self::LIST => true]);
        $machine->unpack(array_diff_key($new, $list));
        $machine->unpack($list);
    }

    private static function folder(): string
    {
        return dirname(__DIR__).'/resources/bot/js/';
    }

    /** @return array<string, string> */
    private static function files(): array
    {
        $files = [];
        $all = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(self::folder(), \FilesystemIterator::SKIP_DOTS));
        foreach ($all as $file) {
            $path = str_replace('\\', '/', substr($file->getPathname(), strlen(self::folder())));
            $files[self::NAMES[$path] ?? $path] = (string) file_get_contents($file->getPathname());
        }
        ksort($files);

        return $files;
    }
}
