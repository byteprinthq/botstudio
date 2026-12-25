<?php

declare(strict_types=1);

namespace BotStudio;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Models\Server;

/** For people who write: commands, sending a message, the play area, what the bot remembers, and examples. */
final class ToolsController
{
    private const string NAME = '/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,59}\.json$/D';

    private const int LARGEST = 1024 * 1024;

    public function commands(Request $request, Server $server): JsonResponse
    {
        Rights::need($request->user(), $server, 'modules');
        $code = Commands::inCode(new Machine($server));
        $token = Bot::token($server);
        if ($token === '') {
            return new JsonResponse(['known' => false, 'mark' => null, 'lines' => Commands::compare($code ?? [], [])]);
        }
        $known = (new Platform($token))->commands();

        return new JsonResponse(['known' => true, 'mark' => $code === null ? null : Commands::mark($code), 'lines' => Commands::compare($code ?? [], $known)]);
    }

    public function publish(Request $request, Server $server): JsonResponse
    {
        Rights::need($request->user(), $server, 'modules');
        $code = Commands::inCode(new Machine($server)) ?? throw new Refused('no_commands');
        // The bot may have started with others since this person looked.
        if (! is_string($request->input('mark')) || ! hash_equals(Commands::mark($code), $request->input('mark'))) {
            throw new Refused('changed', 409);
        }
        $token = Bot::token($server);
        if ($token === '') {
            throw new Refused('no_token');
        }
        $known = (new Platform($token))->publish(array_column($code, 'json'));
        Activity::event('server:botstudio.commands')->subject($server)->property(['count' => count($code)])->log();

        return new JsonResponse(['known' => true, 'mark' => Commands::mark($code), 'lines' => Commands::compare($code, $known)]);
    }

    /** A message into a room, or something in the play area. The bot answers a moment later. */
    public function ask(Request $request, Server $server): JsonResponse
    {
        Rights::need($request->user(), $server, 'modules');
        $data = $request->validate([
            'do' => ['required', 'in:send,play'],
            'message' => ['nullable', 'string', 'regex:/^[A-Za-z0-9]{1,40}$/'],
            'room' => ['nullable', 'string', 'regex:/^[0-9A-HJKMNP-TV-Z]{26}$/'],
            'act' => ['required_if:do,play', 'nullable', 'in:open,close,command,press,form,write,join'],
            'as' => ['nullable', 'in:owner,member'],
            'name' => ['nullable', 'string', 'max:64'],
            'custom' => ['nullable', 'string', 'max:100'],
            'content' => ['nullable', 'string', 'max:2000'],
            'values' => ['nullable', 'array', 'max:25'],
            'values.*' => ['string', 'max:100'],
            'options' => ['nullable', 'array', 'max:25'],
            'fields' => ['nullable', 'array', 'max:10'],
            'fields.*' => ['nullable', 'string', 'max:4000'],
        ]);
        if (strlen((string) json_encode($data)) > 32 * 1024) {
            throw new Refused('field');
        }
        $machine = new Machine($server);
        if ($machine->at('lib/mail.js') === null) {
            throw new Refused('base_old');
        }
        $runs = in_array($machine->state(), ['running', 'starting'], true);
        if ($data['do'] === 'send') {
            if (! $runs) {
                throw new Refused('not_running', 409);
            }
            Activity::event('server:botstudio.send')->subject($server)->property(['channel' => $data['room'] ?? ''])->log();
        } elseif ($data['act'] === 'open') {
            $new = [Mail::FOLDER.'/open' => ['data' => '', 'mode' => 0644]];
            $play = (string) file_get_contents(dirname(__DIR__).'/resources/play/play.js');
            if ($machine->at('lib/play.js') === null || $machine->read('lib/play.js') !== $play) {
                $new['lib/play.js'] = ['data' => $play, 'mode' => 0644];
            }
            $machine->unpack($new);
        } elseif (! $runs) {
            throw new Refused('not_running', 409);
        }

        return new JsonResponse(['id' => Mail::ask($machine, array_filter($data, fn (mixed $one): bool => $one !== null)), 'start' => ! $runs]);
    }

    public function answer(Request $request, Server $server, string $id): JsonResponse
    {
        Rights::need($request->user(), $server, 'modules');

        return new JsonResponse(['answer' => Mail::answer(new Machine($server), $id)]);
    }

    /** What the bot remembers: the files in data/. */
    public function data(Request $request, Server $server): JsonResponse
    {
        Rights::need($request->user(), $server, 'modules');
        $files = [];
        foreach ((new Machine($server))->list('data') as $name => $about) {
            if ($about['file'] && preg_match(self::NAME, (string) $name)) {
                $files[] = ['name' => (string) $name, 'size' => $about['size'], 'time' => $about['time']];
            }
        }
        usort($files, fn (array $a, array $b): int => strcmp($a['name'], $b['name']));

        return new JsonResponse(['files' => array_slice($files, 0, 200)]);
    }

    public function file(Request $request, Server $server, string $name): JsonResponse
    {
        Rights::need($request->user(), $server, 'modules');
        $machine = new Machine($server);
        $about = preg_match(self::NAME, $name) ? $machine->at("data/$name") : null;
        if ($about === null || ! $about['file']) {
            throw new Refused('no_file', 404);
        }
        if ($about['size'] > self::LARGEST) {
            throw new Refused('file_large', 422, ['path' => $name]);
        }

        return new JsonResponse(['name' => $name, 'text' => mb_scrub(Leaks::hide((string) $machine->read("data/$name", self::LARGEST)))]);
    }

    public function examples(Request $request, Server $server): JsonResponse
    {
        Rights::need($request->user(), $server, 'modules');
        $there = (new Machine($server))->list('commands');

        return new JsonResponse(['examples' => array_map(fn (string $id): array => ['id' => $id, 'code' => self::example($id), 'there' => isset($there["$id.js"])], self::EXAMPLES)]);
    }

    /** An example becomes a file of the person's own. One that is there already stays. */
    public function take(Request $request, Server $server): JsonResponse
    {
        Rights::need($request->user(), $server, 'modules');
        $id = $request->input('id');
        if (! in_array($id, self::EXAMPLES, true)) {
            throw new Refused('field');
        }
        $machine = new Machine($server);
        if ($machine->at("commands/$id.js") !== null) {
            throw new Refused('file_there', 409, ['path' => "commands/$id.js"]);
        }
        $machine->unpack(["commands/$id.js" => ['data' => self::example($id), 'mode' => 0644]]);
        Activity::event('server:botstudio.example')->subject($server)->property(['file' => "commands/$id.js"])->log();

        return new JsonResponse(['path' => "commands/$id.js"]);
    }

    private const array EXAMPLES = ['dice', 'avatar', 'info', 'suggest', 'daily', 'counter', 'menu'];

    private static function example(string $id): string
    {
        return (string) file_get_contents(dirname(__DIR__)."/resources/examples/$id.js");
    }
}
