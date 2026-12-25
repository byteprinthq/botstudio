<?php

declare(strict_types=1);

namespace BotStudio;

/** The parts of the bot, from resources/bot/modules.json: their fields, and what each needs from Zrzur. */
final class Modules
{
    /** Zrzur's permissions as bits. */
    public const array BITS = [
        'ManageChannels' => 0, 'ManageGuild' => 1, 'ManagePermissions' => 2, 'ManageRoles' => 3, 'KickMembers' => 6, 'BanMembers' => 7, 'ModerateMembers' => 8,
        'AssignRoles' => 9, 'ViewChannel' => 20, 'ReadMessageHistory' => 21, 'SendMessages' => 22, 'ManageMessages' => 23, 'EmbedLinks' => 26, 'AttachFiles' => 27, 'MentionRoles' => 38, 'CreatePolls' => 50,
    ];

    public const array LANGUAGES = ['en', 'ar', 'de', 'fr', 'es', 'ru', 'zh-Hans'];

    /** @return array<string, array<string, mixed>> */
    public static function all(): array
    {
        static $all = null;

        return $all ??= json_decode((string) file_get_contents(__DIR__.'/../resources/bot/modules.json'), true, 32, JSON_THROW_ON_ERROR);
    }

    /**
     * What the parts that are on need: only that goes into the invite link.
     *
     * @param  array<string, mixed>  $given  modules of settings.json
     * @return array{intents: list<string>, rights: list<string>, number: string}
     */
    public static function needs(array $given): array
    {
        $intents = [];
        // Reading and writing in a room is what every bot does.
        $rights = ['ViewChannel', 'SendMessages'];
        foreach (self::all() as $id => $about) {
            $options = $given[$id] ?? null;
            if (! is_array($options) || ($options['on'] ?? false) !== true) {
                continue;
            }
            foreach ([$about, ...self::parts($about['fields'], $options)] as $part) {
                $intents = [...$intents, ...($part['intents'] ?? [])];
                $rights = [...$rights, ...($part['rights'] ?? [])];
            }
        }
        $rights = array_values(array_unique($rights));

        return [
            'intents' => array_values(array_unique($intents)),
            'rights' => $rights,
            // As text: the number is larger than what JavaScript counts exactly.
            'number' => (string) array_sum(array_map(fn (string $right): int => 1 << self::BITS[$right], $rights)),
        ];
    }

    /**
     * The settings as a person sent them, made into what the bot reads. What is not known is left out; what cannot be right is refused with the place.
     *
     * @param  array<string, mixed>  $given
     * @return array<string, mixed>
     */
    public static function clean(array $given): array
    {
        $clean = [];
        foreach (self::all() as $id => $about) {
            $options = $given[$id] ?? null;
            if (is_array($options)) {
                // A part that is off may be half filled in.
                $on = ($options['on'] ?? false) === true;
                $clean[$id] = ['on' => $on] + self::fields($about['fields'], $options, $id, $on);
            }
        }

        return $clean;
    }

    /**
     * What single fields need, when they are filled in and seen; also inside lists.
     *
     * @return list<array<string, list<string>>>
     */
    private static function parts(array $fields, array $given): array
    {
        $parts = [];
        foreach ($fields as $key => $field) {
            $value = $given[$key] ?? $field['default'];
            if ($value === '' || $value === false || $value === [] || ! self::seen($field, $fields, $given)) {
                continue;
            }
            if (isset($field['needs'])) {
                $parts[] = $field['needs'];
            }
            if ($field['kind'] === 'list' && is_array($value)) {
                foreach ($value as $row) {
                    $parts = [...$parts, ...(is_array($row) ? self::parts($field['fields'], $row) : [])];
                }
            }
        }

        return $parts;
    }

    /** "when": "do:text|message" shows a field only then; without a colon: while the other one is filled in. */
    private static function seen(array $field, array $fields, array $given): bool
    {
        if (! isset($field['when'])) {
            return true;
        }
        [$key, $wanted] = [...explode(':', $field['when'], 2), null];
        $value = $given[$key] ?? $fields[$key]['default'];

        return $wanted === null ? ! in_array($value, ['', false, []], true) : in_array($value, explode('|', $wanted), true);
    }

    /** "roles.panels.0.name" as a person sees it: the part and the field, and which entry of a list. */
    private static function place(string $place): string
    {
        $parts = explode('.', $place);
        $word = fn (string $key): string => (string) trans("ext-botstudio::ui.$key");
        $number = array_filter($parts, is_numeric(...));

        return $word('module.'.$parts[0]).': '.$word('field.'.implode('_', array_filter($parts, fn (string $part): bool => ! is_numeric($part))))
            .($number === [] ? '' : ' ('.implode(', ', array_map(fn (string $one): int => (int) $one + 1, $number)).')');
    }

    /** @return array<string, mixed> */
    private static function fields(array $fields, array $given, string $place, bool $strict): array
    {
        $clean = [];
        foreach ($fields as $key => $field) {
            $value = $given[$key] ?? $field['default'];
            // The panel turns every empty text into null on its way in: emptied stays emptied, it does not become the default again.
            if (array_key_exists($key, $given) && $given[$key] === null && in_array($field['kind'], ['text', 'long', 'url', 'slug', 'pick', 'room', 'role', 'group'], true)) {
                $value = '';
            }
            // What is not seen need not be filled in.
            $clean[$key] = self::value($field, $value, "$place.$key", $strict && self::seen($field, $fields, $given));
        }

        return $clean;
    }

    private static function value(array $field, mixed $value, string $place, bool $strict): mixed
    {
        $no = fn (string $why = 'field') => throw new Refused($why, 422, ['place' => self::place($place)]);
        $text = function () use ($field, $value, $no, $strict, $place): string {
            $text = is_string($value) ? trim(str_replace("\r\n", "\n", $value)) : $no();
            if (! mb_check_encoding($text, 'UTF-8') || preg_match('/[\x00-\x08\x0b-\x1f\x7f]/', $text)) {
                $no();
            }
            if (mb_strlen($text) > ($field['max'] ?? 200)) {
                $no('field_long');
            }

            return $text === '' && $strict && ($field['must'] ?? false) ? $no('field_empty') : $text;
        };
        $id = fn (mixed $one): string => is_string($one) && preg_match('/^([0-9A-HJKMNP-TV-Z]{26})?$/D', $one) ? $one : $no();

        return match ($field['kind']) {
            'switch' => is_bool($value) ? $value : $no(),
            'number' => is_int($value) && $value >= $field['min'] && $value <= $field['max'] ? $value : $no('field_number'),
            'choice' => in_array($value, $field['choices'], true) ? $value : $no(),
            // What Zrzur allows for names of commands.
            'slug' => ($found = $text()) === '' || (preg_match('/^[-_\p{L}\p{N}]{1,32}$/uD', $found) && mb_strtolower($found) === $found) ? $found : $no('field_slug'),
            'pick' => is_string($value) && preg_match('/^[a-z0-9]{0,20}$/D', $value) ? ($value === '' && $strict && ($field['must'] ?? false) ? $no('field_empty') : $value) : $no(),
            'colour' => is_string($value) && preg_match('/^#[0-9a-f]{6}$/iD', $value) ? strtolower($value) : $no(),
            'room', 'role', 'group' => $id($value) === '' && $strict && ($field['must'] ?? false) ? $no('field_empty') : $value,
            'rooms' => is_array($value) && count($value) <= $field['max'] ? array_values(array_unique(array_filter(array_map($id, $value)))) : $no(),
            'text' => str_contains($found = $text(), "\n") ? $no() : $found,
            'long' => $text(),
            'url' => ($found = $text()) === '' || preg_match('~^https?://[^\s/]+\S*$~iD', $found) ? $found : $no('field_url'),
            'words' => is_array($value) && count($value) <= $field['max']
                ? array_values(array_unique(array_filter(array_map(fn (mixed $one): string => is_string($one) && mb_strlen($one) <= 60 && ! preg_match('/[\x00-\x1f]/', $one) ? trim($one) : $no(), $value), fn (string $one): bool => $one !== ''))) : $no(),
            'list' => self::rows($field, $value, $place, $strict),
            default => $no(),
        };
    }

    /** @return list<array<string, mixed>> */
    private static function rows(array $field, mixed $value, string $place, bool $strict): array
    {
        if (! is_array($value) || ! array_is_list($value) || count($value) > $field['max']) {
            throw new Refused('field', 422, ['place' => self::place($place)]);
        }
        if ($value === [] && $strict && ($field['must'] ?? false)) {
            throw new Refused('field_empty', 422, ['place' => self::place($place)]);
        }
        $rows = $ids = $names = [];
        foreach ($value as $at => $row) {
            if (! is_array($row)) {
                throw new Refused('field', 422, ['place' => self::place($place.'.'.$at)]);
            }
            $clean = self::fields($field['fields'], $row, "$place.$at", $strict);
            if ($field['id'] ?? false) {
                // Buttons that are posted already carry this id, so it stays with its row whatever is moved or renamed.
                $id = is_string($row['id'] ?? null) && preg_match('/^[a-z0-9]{1,20}$/D', $row['id']) && ! in_array($row['id'], $ids, true) ? $row['id'] : bin2hex(random_bytes(4));
                $ids[] = $id;
                $clean = ['id' => $id] + $clean;
            }
            // Zrzur knows a command, and a command its fields, by the name: two of one name cannot both be.
            if (($field['fields']['name']['kind'] ?? '') === 'slug' && $clean['name'] !== '') {
                if (in_array($clean['name'], $names, true)) {
                    throw new Refused('field_twice', 422, ['place' => self::place("$place.$at.name")]);
                }
                $names[] = $clean['name'];
            }
            $rows[] = $clean;
        }

        return $rows;
    }
}
