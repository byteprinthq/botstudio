<?php

declare(strict_types=1);

namespace BotStudio;

use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Pterodactyl\Exceptions\Http\Connection\DaemonConnectionException;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Models\Server;

/** What the page shows, and the settings of the parts. */
final class StudioController
{
    public function here(Server $server): JsonResponse
    {
        return new JsonResponse(['show' => Bot::fits($server)]);
    }

    public function show(Request $request, Server $server): JsonResponse
    {
        $user = $request->user();
        Rights::need($user, $server, 'view');
        $can = Rights::of($user, $server);
        $bot = Bot::query()->find($server->id);
        $has = Bot::token($server) !== '';
        $answer = [
            'can' => $can,
            'state' => null, 'health' => null, 'live' => null, 'base' => null, 'settings' => null, 'mark' => null, 'broken' => false,
            'token' => $has,
            'bot' => $bot !== null && $has ? ['id' => $bot->bot_id, 'name' => $bot->name, 'avatar' => $bot->avatar] : null,
            // The same bot twice answers everything twice.
            'twice' => $bot !== null && $has && Bot::query()->where('bot_id', $bot->bot_id)->where('server_id', '!=', $server->id)->exists(),
            'portal' => Rules::get('portal'),
            'app' => Rules::get('app'),
            'most' => (int) Allowed::limit($server, 'modules', 100),
            'modules' => Modules::all(),
            'needs' => null,
        ];
        if ($server->isInstalled() && ! $server->isSuspended()) {
            try {
                $machine = new Machine($server);
                $answer['state'] = $machine->state();
                if ($can['files'] && $answer['state'] !== null) {
                    $kind = Base::kind($machine);
                    $settings = Settings::read($machine);
                    $shown = $settings->shown();
                    $answer = array_merge($answer, [
                        'base' => ['kind' => $kind, 'runs' => Base::runs($server->image), 'old' => $kind === 'ours' && Base::old($machine)],
                        'live' => Live::read($machine), 'settings' => $shown, 'mark' => $settings->mark, 'broken' => $settings->broken, 'needs' => Modules::needs($shown['modules']),
                    ]);
                }
                if ($answer['state'] === 'offline' && $can['console']) {
                    $answer['health'] = Health::look($machine->logs());
                }
            } catch (DaemonConnectionException) {
                $answer['state'] = null;
            }
        }

        return new JsonResponse($answer);
    }

    /** Asked every few seconds while somebody looks: only what changes by itself. */
    public function live(Request $request, Server $server): JsonResponse
    {
        Rights::need($request->user(), $server, 'view');
        $can = Rights::of($request->user(), $server);
        try {
            $machine = new Machine($server);
            $state = $machine->state();

            return new JsonResponse([
                'state' => $state,
                'live' => $can['files'] && $state !== null ? Live::read($machine) : null,
                'health' => $state === 'offline' && $can['console'] ? Health::look($machine->logs()) : null,
            ]);
        } catch (DaemonConnectionException) {
            return new JsonResponse(['state' => null, 'live' => null, 'health' => null]);
        }
    }

    public function save(Request $request, Server $server): JsonResponse
    {
        Rights::need($request->user(), $server, 'modules');
        $data = $request->validate([
            'mark' => ['present', 'nullable', 'string', 'max:64'],
            'language' => ['required', 'in:'.implode(',', Modules::LANGUAGES)],
            'status' => ['required', 'array:mode,text'],
            'status.mode' => ['required', 'in:online,idle,dnd,invisible'],
            'status.text' => ['present', 'nullable', 'string', 'max:128', 'not_regex:/[\x00-\x1f]/'],
            'modules' => ['present', 'array', 'max:100'],
            'restart' => ['boolean'],
        ]);
        // Read, compare and write are one step: of two who save at the same moment, the second finds the file changed.
        try {
            return Cache::lock("botstudio:settings:$server->id", 30)->block(10, fn (): JsonResponse => $this->write($request, $server, $data));
        } catch (LockTimeoutException) {
            throw new Refused('busy', 409);
        }
    }

    /** @param array<string, mixed> $data */
    private function write(Request $request, Server $server, array $data): JsonResponse
    {
        $machine = new Machine($server);
        $before = Settings::read($machine);
        // Somebody else, or a hand in the file, was quicker: nothing of theirs is written over unseen.
        if ($before->mark !== (string) $data['mark']) {
            throw new Refused('changed', 409);
        }
        $was = $before->shown()['modules'];
        $text = $before->with(['language' => $data['language'], 'status' => ['mode' => $data['status']['mode'], 'text' => (string) $data['status']['text']], 'modules' => $request->input('modules')]);
        $on = array_keys(array_filter(array_diff_key(json_decode($text, true)['modules'], ['own' => true]), fn (mixed $one): bool => ($one['on'] ?? false) === true));
        $more = array_filter($on, fn (string $id): bool => ! ($was[$id]['on'] ?? false)) !== [];
        // Fewer allowed than are on already: those keep running, only no more are added.
        if ($more && count($on) > ($most = (int) Allowed::limit($server, 'modules', 100))) {
            throw new Refused('plan_modules', 403, ['count' => $most]);
        }
        $machine->write(Settings::FILE, $text);
        Activity::event('server:botstudio.settings')->subject($server)->property(['modules' => mb_substr(implode(', ', $on), 0, 200)])->log();
        $restarted = ($data['restart'] ?? false) && $request->user()->can('control.restart', $server) && $machine->state() === 'running';
        if ($restarted) {
            $machine->power('restart');
        }

        return new JsonResponse(['mark' => ($now = Settings::of($text))->mark, 'settings' => $now->shown(), 'restarted' => $restarted]);
    }
}
