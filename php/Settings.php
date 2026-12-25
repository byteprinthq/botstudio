<?php

declare(strict_types=1);

namespace BotStudio;

/** settings.json on the server. What somebody wrote into it by hand and this page does not know stays in it. */
final class Settings
{
    public const string FILE = 'settings.json';

    public const int MOST = 512 * 1024;

    private const array MODES = ['online', 'idle', 'dnd', 'invisible'];

    /** @param array<string, mixed> $all */
    private function __construct(public readonly array $all, public readonly string $mark, public readonly bool $broken) {}

    public static function read(Machine $machine): self
    {
        $found = $machine->at(self::FILE);
        if ($found !== null && (! $found['file'] || $found['size'] > self::MOST)) {
            throw new Refused('settings_large');
        }

        return self::of($found === null ? '' : (string) $machine->read(self::FILE, self::MOST));
    }

    public static function of(string $text): self
    {
        $all = $text === '' ? [] : json_decode($text, true, 32);

        return new self(is_array($all) ? $all : [], $text === '' ? '' : hash('xxh128', $text), $text !== '' && ! is_array($all));
    }

    /** @return array{language: string, status: array{mode: string, text: string}, modules: array<string, mixed>} */
    public function shown(): array
    {
        $modules = is_array($this->all['modules'] ?? null) ? $this->all['modules'] : [];
        $shown = [];
        foreach (Modules::all() as $id => $about) {
            $given = is_array($modules[$id] ?? null) ? $modules[$id] : [];
            $shown[$id] = ['on' => ($given['on'] ?? false) === true];
            foreach ($about['fields'] as $key => $field) {
                // Written by hand and of another kind: the form begins with what the bot does itself.
                $shown[$id][$key] = array_key_exists($key, $given) && gettype($given[$key]) === gettype($field['default']) ? $given[$key] : $field['default'];
            }
        }
        $status = is_array($this->all['status'] ?? null) ? $this->all['status'] : [];

        return [
            'language' => in_array($this->all['language'] ?? null, Modules::LANGUAGES, true) ? $this->all['language'] : 'en',
            'status' => [
                'mode' => in_array($status['mode'] ?? null, self::MODES, true) ? $status['mode'] : 'online',
                'text' => is_string($status['text'] ?? null) ? mb_substr($status['text'], 0, 128) : '',
            ],
            'modules' => $shown,
        ];
    }

    /** @param array{language: string, status: array{mode: string, text: string}, modules: array<string, mixed>} $given */
    public function with(array $given): string
    {
        $all = $this->all;
        $all['language'] = $given['language'];
        $all['status'] = $given['status'];
        $all['modules'] = array_merge(is_array($all['modules'] ?? null) ? $all['modules'] : [], Modules::clean($given['modules']));
        $text = json_encode($all, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)."\n";

        return strlen($text) > self::MOST ? throw new Refused('settings_large') : $text;
    }
}
