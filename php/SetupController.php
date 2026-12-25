<?php

declare(strict_types=1);

namespace BotStudio;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Models\Server;

/** The token, the name and picture of the bot, and the base. */
final class SetupController
{
    /** Asks Zrzur whose token it is, and keeps it only when that worked. */
    public function token(Request $request, Server $server): JsonResponse
    {
        Rights::need($request->user(), $server, 'setup');
        // Not validate(): its answer to a mistake can repeat what was sent.
        $token = $request->input('token');
        $token = is_string($token) ? trim($token) : '';
        if (! Platform::looksLikeToken($token)) {
            throw new Refused('token_shape');
        }

        return new JsonResponse(['bot' => $this->keep($server, $token)]);
    }

    /** @return array{id: string, name: string, avatar: ?string} */
    private function keep(Server $server, #[\SensitiveParameter] string $token): array
    {
        if (Bot::variable($server, Bot::TOKEN) === null) {
            throw new Refused('no_variable');
        }
        $me = (new Platform($token))->me();
        Bot::set($server, [Bot::TOKEN => $token, 'ZRZUR_API_URL' => Rules::get('api'), 'ZRZUR_WS_URL' => Rules::get('events')]);
        $this->remember($server, $me);
        Activity::event('server:botstudio.token')->subject($server)->property(['bot' => $me['name']])->log();

        return $me;
    }

    public function forget(Request $request, Server $server): JsonResponse
    {
        Rights::need($request->user(), $server, 'setup');
        Bot::set($server, [Bot::TOKEN => '']);
        Bot::query()->whereKey($server->id)->delete();
        Activity::event('server:botstudio.forget')->subject($server)->log();

        return new JsonResponse(['ok' => true]);
    }

    /** Asks Zrzur again: a name changed in the portal, or a token that somebody filled in under Startup. */
    public function look(Request $request, Server $server): JsonResponse
    {
        Rights::need($request->user(), $server, 'setup');
        $me = (new Platform($this->mine($server)))->me();
        $this->remember($server, $me);

        return new JsonResponse(['bot' => $me]);
    }

    public function profile(Request $request, Server $server): JsonResponse
    {
        Rights::need($request->user(), $server, 'setup');
        $data = $request->validate([
            'name' => ['nullable', 'string', 'min:2', 'max:32', 'not_regex:/[\x{200b}\r\n]/u'],
            // Checked by its content, not by its name. No drawings in text form: they can carry scripts.
            'picture' => ['nullable', 'file', 'max:4096', 'mimetypes:image/png,image/jpeg,image/webp,image/gif'],
        ]);
        $picture = $request->file('picture');
        if (($data['name'] ?? null) === null && $picture === null) {
            throw new Refused('nothing');
        }
        $me = (new Platform($this->mine($server)))->edit($data['name'] ?? null, $picture === null ? null : (string) $picture->get(), $picture?->getMimeType());
        $this->remember($server, $me);
        Activity::event('server:botstudio.profile')->subject($server)->property(['bot' => $me['name']])->log();

        return new JsonResponse(['bot' => $me]);
    }

    public function base(Request $request, Server $server): JsonResponse
    {
        Rights::need($request->user(), $server, 'modules');
        if (! Base::runs($server->image)) {
            throw new Refused('image');
        }
        // Two at once would set each other's files aside.
        $lock = Cache::lock("botstudio:base:$server->id", 60);
        if (! $lock->get()) {
            throw new Refused('busy', 409);
        }
        try {
            $aside = Base::put(new Machine($server));
        } finally {
            $lock->release();
        }
        Activity::event('server:botstudio.base')->subject($server)->log();

        return new JsonResponse(['aside' => $aside]);
    }

    public function leaks(Request $request, Server $server): JsonResponse
    {
        Rights::need($request->user(), $server, 'setup');

        return new JsonResponse(Leaks::find(new Machine($server)));
    }

    /** The token out of .env and into the panel. */
    public function move(Request $request, Server $server): JsonResponse
    {
        Rights::need($request->user(), $server, 'setup');
        $machine = new Machine($server);
        $env = (string) $machine->read('.env', 64 * 1024);
        if (! preg_match('/^[ \t]*(?:export[ \t]+)?'.Bot::TOKEN.'[ \t]*=[ \t]*["\']?(zrzur_bot_[\w.-]+)/m', $env, $found) || ! Platform::looksLikeToken($found[1])) {
            throw new Refused('no_leak');
        }
        // First kept, then taken out: whatever happens in between, it is not lost.
        if (Bot::token($server) === '') {
            $this->keep($server, $found[1]);
        }
        $machine->write('.env', Leaks::without($env));

        return new JsonResponse(['ok' => true]);
    }

    private function mine(Server $server): string
    {
        $token = Bot::token($server);

        return $token === '' ? throw new Refused('no_token') : $token;
    }

    /** @param array{id: string, name: string, avatar: ?string} $me */
    private function remember(Server $server, array $me): void
    {
        Bot::query()->updateOrCreate(['server_id' => $server->id], ['bot_id' => $me['id'], 'name' => $me['name'], 'avatar' => $me['avatar']]);
    }
}
