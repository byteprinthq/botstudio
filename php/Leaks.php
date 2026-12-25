<?php

declare(strict_types=1);

namespace BotStudio;

/** Tokens that stand in a file. The answer names the file, never the token. */
final class Leaks
{
    private const string TOKEN = '/zrzur_bot_[0-9A-HJKMNP-TV-Z]{26}\.[\w-]{20,200}/';

    private const array ENDINGS = ['js', 'mjs', 'cjs', 'ts', 'mts', 'jsx', 'tsx', 'json', 'py', 'env', 'txt', 'md', 'yml', 'yaml', 'toml', 'ini', 'cfg', 'conf', 'sh', 'log'];

    private const array SKIP = ['node_modules', '.git', '.npm', '.cache', '.local', '__pycache__', 'venv', '.venv'];

    private const int FILES = 60;

    private const int SIZE = 128 * 1024;

    /** @return array{found: list<string>, all: bool} all: every file was looked at */
    public static function find(Machine $machine): array
    {
        $found = [];
        $looked = 0;
        $folders = [''];
        while ($folders !== []) {
            $folder = array_shift($folders);
            foreach ($machine->list($folder) as $name => $about) {
                $name = (string) $name;
                $path = ltrim("$folder/$name", '/');
                if (! $about['file']) {
                    if (! in_array($name, self::SKIP, true) && substr_count($path, '/') < 2 && count($folders) < 20) {
                        $folders[] = $path;
                    }
                    continue;
                }
                $ending = strtolower(pathinfo($name, PATHINFO_EXTENSION));
                if ($about['size'] > self::SIZE || $about['size'] < 60 || ! (in_array($ending, self::ENDINGS, true) || str_starts_with($name, '.env'))) {
                    continue;
                }
                if (++$looked > self::FILES) {
                    return ['found' => $found, 'all' => false];
                }
                if (preg_match(self::TOKEN, (string) $machine->read($path, self::SIZE)) === 1) {
                    $found[] = $path;
                }
            }
        }

        return ['found' => $found, 'all' => true];
    }

    public static function hide(string $text): string
    {
        // Only the value itself goes: in a file of JSON the quotes and brackets around it stay, so it can still be read.
        $value = '/((?:token|secret|password|key)(?:["\']\s*[:=]\s*["\']|\s*[:=]\s*["\']?))[^\s"\'\\\\,;{}\[\]]+/i';

        return (string) preg_replace(['/zrzur_bot_[0-9A-Z]{26}\.[\w-]+/', $value], ['[token]', '$1[hidden]'], $text);
    }

    /** Takes the token out of .env, where it is of no use any more once the panel hands it over. */
    public static function without(string $env): string
    {
        return (string) preg_replace('/^[ \t]*(?:export[ \t]+)?'.Bot::TOKEN.'[ \t]*=.*(?:\r?\n|$)/m', '', $env);
    }
}
