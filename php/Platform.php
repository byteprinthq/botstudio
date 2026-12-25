<?php

declare(strict_types=1);

namespace BotStudio;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;

/** Zrzur, asked as the bot, at the address the owner of the panel set. Nothing of an answer that failed is passed on: it could repeat what was sent. */
final class Platform
{
    private const int LARGEST = 1024 * 1024;

    private const int PICTURE = 96 * 1024;

    public function __construct(#[\SensitiveParameter] private readonly string $token) {}

    /** What a token of Zrzur looks like, for a first look before anything is sent. */
    public static function looksLikeToken(#[\SensitiveParameter] string $text): bool
    {
        return preg_match('/^zrzur_bot_[0-9A-HJKMNP-TV-Z]{26}\.[\w-]{20,200}$/D', $text) === 1;
    }

    /** @return array{id: string, name: string, avatar: ?string} */
    public function me(): array
    {
        return $this->bot($this->json($this->ask('GET', '/users/@me')));
    }

    /** @return array{id: string, name: string, avatar: ?string} */
    public function edit(?string $name, ?string $picture, ?string $type): array
    {
        $change = $name === null ? [] : ['display_name' => $name];
        if ($picture !== null) {
            $change['avatar'] = $this->upload($picture, (string) $type);
        }

        return $this->bot($this->json($this->ask('PATCH', '/users/@me', $change)));
    }

    /** The commands Zrzur knows of this bot. @return list<array<string, mixed>> */
    public function commands(): array
    {
        return array_values($this->json($this->ask('GET', '/applications/'.$this->me()['id'].'/commands')));
    }

    /** The whole list at once: what is not in it is gone afterwards. @param list<array<string, mixed>> $list @return list<array<string, mixed>> */
    public function publish(array $list): array
    {
        $id = $this->me()['id'];

        return array_values($this->json($this->guard(fn (): Response => $this->client(Rules::get('api'))->send('PUT', Rules::get('api')."/applications/$id/commands", ['json' => $list]), 'commands_refused')));
    }

    private function upload(string $picture, string $type): string
    {
        $answer = $this->guard(fn (): Response => $this->client($this->files())
            ->attach('file', $picture, 'avatar.'.substr($type, 6), ['Content-Type' => $type])
            ->post($this->files().'/avatars'));

        return (string) ($this->json($answer)['id'] ?? throw new Refused('zrzur_odd', 502));
    }

    /** Where Zrzur keeps files: it says so itself. */
    private function files(): string
    {
        static $places = [];
        $api = Rules::get('api');

        return $places[$api] ??= rtrim((string) ($this->json($this->ask('GET', '/'))['features']['autumn']['url'] ?? throw new Refused('zrzur_odd', 502)), '/');
    }

    /** @param array<string, mixed> $user */
    private function bot(array $user): array
    {
        $id = (string) ($user['_id'] ?? '');
        if (! isset($user['bot']) || ! preg_match('/^[0-9A-HJKMNP-TV-Z]{26}$/D', $id)) {
            throw new Refused('not_a_bot');
        }

        return [
            'id' => $id,
            'name' => mb_substr((string) ($user['display_name'] ?? $user['username'] ?? ''), 0, 64),
            'avatar' => $this->picture((string) ($user['avatar']['_id'] ?? '')),
        ];
    }

    /** The picture itself, small, so that nobody's browser has to ask Zrzur for it. None is no trouble. */
    private function picture(string $id): ?string
    {
        if (! preg_match('/^[\w-]{1,128}$/D', $id)) {
            return null;
        }
        try {
            $answer = $this->client($this->files(), false)->get($this->files()."/avatars/$id");
            $body = $answer->successful() ? $answer->body() : '';
            $type = $body === '' || strlen($body) > self::PICTURE ? false : (getimagesizefromstring($body)['mime'] ?? false);

            return in_array($type, ['image/png', 'image/jpeg', 'image/webp', 'image/gif'], true) ? "data:$type;base64,".base64_encode($body) : null;
        } catch (ConnectionException|Refused) {
            return null;
        }
    }

    /** @param array<string, mixed> $body */
    private function ask(string $method, string $path, array $body = []): Response
    {
        $api = Rules::get('api');

        return $this->guard(fn (): Response => $this->client($api)->send($method, $api.$path, $body === [] ? [] : ['json' => $body]));
    }

    private function client(string $url, bool $signed = true): PendingRequest
    {
        $client = Outside::to($url, 12)->acceptJson();

        return $signed ? $client->withHeaders(['x-bot-token' => $this->token]) : $client;
    }

    /** @param callable(): Response $work */
    private function guard(callable $work, string $wrong = 'name_refused'): Response
    {
        try {
            $answer = $work();
        } catch (ConnectionException) {
            throw new Refused('zrzur_away', 502);
        }
        $status = $answer->status();
        if ($answer->successful()) {
            return $answer;
        }
        $type = (string) ($answer->json('type') ?? '');
        throw match (true) {
            $status === 401 => new Refused('token_wrong'),
            $status === 429 => new Refused('zrzur_busy', 429),
            $status >= 500 => new Refused('zrzur_away', 502),
            $status >= 300 && $status < 400 => new Refused('zrzur_moved', 502),
            in_array($type, ['ProfileTextFiltered', 'InvalidUsername', 'FailedValidation'], true) => new Refused($wrong, 422, ['what' => mb_substr(Leaks::hide((string) (is_string($answer->json('error')) ? $answer->json('error') : '')), 0, 200)]),
            in_array($type, ['FileTooLarge', 'FileTypeNotAllowed', 'ImageProcessingFailed'], true) => new Refused('picture_refused'),
            default => new Refused('zrzur_refused', 422, ['what' => preg_match('/^\w{1,60}$/', $type) ? $type : (string) $status]),
        };
    }

    /** @return array<string, mixed> */
    private function json(Response $answer): array
    {
        $body = $answer->body();
        $all = strlen($body) > self::LARGEST ? null : json_decode($body, true, 32);

        return is_array($all) ? $all : throw new Refused('zrzur_odd', 502);
    }
}
