<?php

declare(strict_types=1);

namespace BotStudio;

/** Questions to the running bot: a file in its folder, and the answer in another one. */
final class Mail
{
    public const string FOLDER = 'data/ask';

    private const int LARGEST = 1024 * 1024;

    /** @param array<string, mixed> $body @return string by this the answer is known */
    public static function ask(Machine $machine, array $body): string
    {
        $waiting = $machine->at(self::FOLDER.'/ask.json');
        if ($waiting !== null && $waiting['time'] > time() - 10) {
            throw new Refused('busy', 409);
        }
        $id = bin2hex(random_bytes(8));
        $machine->unpack([self::FOLDER.'/ask.json' => ['data' => (string) json_encode(['id' => $id] + $body, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), 'mode' => 0644]]);

        return $id;
    }

    /** @return array<string, mixed>|null null: not yet */
    public static function answer(Machine $machine, string $id): ?array
    {
        $about = $machine->at(self::FOLDER.'/answer.json');
        if ($about === null || $about['size'] > self::LARGEST) {
            return null;
        }
        $all = json_decode(Leaks::hide((string) $machine->read(self::FOLDER.'/answer.json', self::LARGEST)), true, 32);

        return is_array($all) && ($all['id'] ?? null) === $id ? $all : null;
    }
}
