<?php
// Every route through the real panel and a real node, against the pretended Zrzur. Used by tests/panel.sh.
declare(strict_types=1);

use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Pterodactyl\Facades\Daemon;
use Pterodactyl\Facades\Extensions;
use Pterodactyl\Models\ActivityLog;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;

require '/app/vendor/autoload.php';
$app = require '/app/bootstrap/app.php';
$kernel = $app->make(Kernel::class);
$kernel->bootstrap();
$free = fn (): object => new class
{
    public function handle($request, $next)
    {
        return $next($request);
    }
};
foreach ([Illuminate\Foundation\Http\Middleware\ValidateCsrfToken::class, Illuminate\Routing\Middleware\ThrottleRequests::class] as $class) {
    $app->bind($class, $free);
}
$wrong = $asked = 0;
$is = function (string $what, mixed $want, mixed $got) use (&$wrong, &$asked): void {
    $asked++;
    if ($want !== $got) {
        $wrong++;
        echo "WRONG $what: wanted ", json_encode($want), ', got ', substr((string) json_encode($got), 0, 600), "\n";
    }
};
$content = '';
$seen = '';
$ask = function (?User $user, Server $on, string $method, string $path = '', array $body = [], array $files = []) use ($app, $kernel, &$content, &$seen): int {
    $app->forgetScopedInstances();
    $url = "/api/client/servers/{$on->uuid}/extensions/botstudio$path";
    $request = $files === []
        ? Request::create($url, $method, server: ['HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json'], content: $method === 'GET' ? null : json_encode($body))
        : Request::create($url, $method, $body, [], $files, ['HTTP_ACCEPT' => 'application/json']);
    $app->instance('request', $request);
    $app['auth']->forgetGuards();
    if ($user) {
        $app['auth']->guard('web')->setUser($user->fresh());
    }
    $answer = $kernel->handle($request);
    $seen .= $content = (string) $answer->getContent();

    return $answer->getStatusCode();
};
$json = function (?string $key = null) use (&$content): mixed {
    return data_get(json_decode($content, true), $key);
};
$why = fn (): mixed => $json('errors.0.code');
$server = fn (string $kind): Server => Server::query()->where('egg_id', Egg::query()->where('name', "botsx-test $kind bot")->value('id'))->firstOrFail();
$one = $server('javascript');
$two = $server('second');
[$helper, $viewer, $out] = array_map(fn (string $name): User => User::query()->where('username', $name)->firstOrFail(), ['botsxhelper', 'botsxviewer', 'botsxout']);
$admin = User::query()->findOrFail($one->owner_id);
$zrzur = 'http://'.getenv('BOTSX_ZRZUR');
$files = fn (Server $on) => Daemon::server($on)->files();
// Made up here, of nobody: what it ends with says how the pretended Zrzur answers.
$token = fn (string $how): string => 'zrzur_bot_01J00000000000000000000000.'.str_repeat('aB3x', 8)."_$how";
$until = function (Server $on, string $state): string {
    for ($i = 0; $i < 90 && ($now = (string) (Daemon::server($on)->details()['state'] ?? '')) !== $state; $i++) {
        sleep(1);
    }

    return $now;
};
$stored = fn (Server $on, string $name): ?string => $on->variables()->where('env_variable', $name)->first()?->getAttribute('server_value');
$began = now()->subSecond();

// Rights
foreach ([['GET', ''], ['GET', '/live'], ['PUT', '/settings'], ['PUT', '/token'], ['DELETE', '/token'], ['POST', '/look'], ['POST', '/profile'], ['POST', '/base'], ['POST', '/leaks'], ['POST', '/leaks/move'],
    ['GET', '/commands'], ['POST', '/commands'], ['POST', '/ask'], ['GET', '/ask/0123456789abcdef'], ['GET', '/data'], ['GET', '/data/live.json'], ['GET', '/examples'], ['POST', '/examples']] as [$method, $path]) {
    $is("stranger $method $path", 404, $ask($out, $one, $method, $path));
    $is("nobody $method $path", 401, $ask(null, $one, $method, $path));
    if (! in_array($path, ['', '/live'], true)) {
        $is("viewer $method $path", 403, $ask($viewer, $one, $method, $path));
        // The helper has our rights but not the panel's rights behind them.
        $is("helper $method $path", 403, $ask($helper, $one, $method, $path));
    }
}
$is('viewer may look', 200, $ask($viewer, $one, 'GET'));
$is('viewer sees no files', [null, null, false], [$json('settings'), $json('live'), $json('can.files')]);
$is('helper sees settings', 200, $ask($helper, $one, 'GET'));
$is('helper reads them', 'en', $json('settings.language'));
$is('here', [200, true], [$ask($admin, $one, 'GET', '/here'), $json('show')]);
$other = Server::query()->whereNotIn('id', [$one->id, $two->id])->whereNull('status')->whereHas('egg', fn ($egg) => $egg->whereDoesntHave('variables', fn ($all) => $all->where('env_variable', 'ZRZUR_BOT_TOKEN')))->first();
if ($other) {
    $code = $ask(User::query()->findOrFail($other->owner_id), $other, 'GET', '/here');
    // Plans, where installed, may close it there altogether.
    $is('not on another server', true, $code === 403 || $json('show') === false);
}

// The token
$is('installed by the egg', ['ours', true, false, false], [$ask($admin, $one, 'GET') === 200 ? $json('base.kind') : null, $json('base.runs'), $json('base.old'), $json('token')]);
foreach (['x' => 'token_shape', '' => 'token_shape', str_repeat('a', 200000) => 'token_shape', $token('wrong') => 'token_wrong', $token('busy') => 'zrzur_busy', $token('away') => 'zrzur_away', $token('moved') => 'zrzur_moved', $token('odd') => 'zrzur_odd', $token('person') => 'not_a_bot'] as $given => $key) {
    $ask($admin, $one, 'PUT', '/token', ['token' => (string) $given]);
    $is("token $key", $key, $why());
}
$ask($admin, $one, 'PUT', '/token', ['token' => ['a']]);
$is('token as a list', 'token_shape', $why());
$is('nothing kept of those', '', (string) $stored($one, 'ZRZUR_BOT_TOKEN'));
$is('the right token', 200, $ask($admin, $one, 'PUT', '/token', ['token' => ' '.$token('good')."\n"]));
$is('whose', '01KG0000000000000000000001', $json('bot.id'));
$is('kept, with the addresses', [$token('good'), $zrzur], [$stored($one, 'ZRZUR_BOT_TOKEN'), $stored($one, 'ZRZUR_API_URL')]);
$is('shown as there', [200, true, 'user01', false], [$ask($admin, $one, 'GET'), $json('token'), $json('bot.name'), $json('twice')]);
$ask($admin, $two, 'PUT', '/token', ['token' => $token('good')]);
$is('the same bot twice', [200, true], [$ask($admin, $two, 'GET'), $json('twice')]);
$is('taken out', 200, $ask($admin, $two, 'DELETE', '/token'));
$is('gone', [200, false, null, ''], [$ask($admin, $two, 'GET'), $json('token'), $json('bot'), (string) $stored($two, 'ZRZUR_BOT_TOKEN')]);
$ask($admin, $two, 'POST', '/profile', ['name' => 'Mia']);
$is('no profile without a token', 'no_token', $why());

// Name and picture
$is('name', [200, 'زرزور <b>1</b>'], [$ask($admin, $one, 'POST', '/profile', ['name' => 'زرزور <b>1</b>']), $json('bot.name')]);
$ask($admin, $one, 'POST', '/profile', ['name' => 'Forbidden']);
$is('a name Zrzur refuses', 'name_refused', $why());
$is('name too long', 422, $ask($admin, $one, 'POST', '/profile', ['name' => str_repeat('a', 33)]));
$ask($admin, $one, 'POST', '/profile', []);
$is('nothing to change', 'nothing', $why());
$upload = function (string $data, string $name): Illuminate\Http\UploadedFile {
    $path = tempnam(sys_get_temp_dir(), 'botsx');
    file_put_contents($path, $data);

    return new Illuminate\Http\UploadedFile($path, $name, null, null, true);
};
$png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');
$is('picture', 200, $ask($admin, $one, 'POST', '/profile', [], ['picture' => $upload($png, 'a.png')]));
$is('picture comes back', true, str_starts_with((string) $json('bot.avatar'), 'data:image/png;base64,'));
$is('a page as a picture', 422, $ask($admin, $one, 'POST', '/profile', [], ['picture' => $upload('<html><script>1</script>', 'a.png')]));
$is('a drawing with scripts', 422, $ask($admin, $one, 'POST', '/profile', [], ['picture' => $upload('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', 'a.svg')]));

// Settings
$ask($admin, $one, 'GET');
$settings = $json('settings');
$mark = $json('mark');
$settings['language'] = 'ar';
$settings['modules']['welcome'] = ['on' => true, 'room' => '01KG0000000000000000000011', 'text' => 'أهلًا {user} <script>'] + $settings['modules']['welcome'];
$is('save', 200, $ask($admin, $one, 'PUT', '/settings', $settings + ['mark' => $mark]));
$is('in the file', 'أهلًا {user} <script>', json_decode($files($one)->getContent('/settings.json'), true)['modules']['welcome']['text']);
$is('two at once', [409, 'changed'], [$ask($admin, $one, 'PUT', '/settings', $settings + ['mark' => $mark]), $why()]);
$ask($admin, $one, 'GET');
$is('needs', ['GuildMembers'], $json('needs.intents'));
$mark = $json('mark');
$bad = $settings;
$bad['modules']['welcome']['colour'] = 'red';
$is('a wrong field', [422, 'field'], [$ask($admin, $one, 'PUT', '/settings', $bad + ['mark' => $mark]), $why()]);
$is('named in words', true, str_contains((string) $json('errors.0.detail'), 'Welcome: Colour of the card') || ($admin->language !== 'en'));
$is('huge', 422, $ask($admin, $one, 'PUT', '/settings', ['mark' => $mark, 'modules' => array_fill(0, 101, [])] + $settings));

// Files with a token
$files($one)->putContent('/.env', "OTHER=1\nZRZUR_BOT_TOKEN={$token('good')}\n");
$files($one)->putContent('/commands/mine.js', "// {$token('good')}\nexport default {};\n");
$is('found', [200, ['.env', 'commands/mine.js']], [$ask($admin, $one, 'POST', '/leaks'), (function () use ($json) { $all = $json('found'); sort($all); return $all; })()]);
$is('moved', 200, $ask($admin, $one, 'POST', '/leaks/move'));
$is('.env keeps the rest', "OTHER=1\n", $files($one)->getContent('/.env'));
$ask($admin, $one, 'POST', '/leaks/move');
$is('nothing left to move', 'no_leak', $why());
$files($one)->deleteFiles('/', ['commands/mine.js']);

// It runs
Daemon::server($one)->power('start');
$is('online', 'running', $until($one, 'running'));
for ($i = 0; $i < 20 && ! ($ask($admin, $one, 'GET', '/live') === 200 && $json('live.count') === 1); $i++) {
    sleep(1);
}
$is('names from Zrzur', ['Zrzur HQ', 1], [$json('live.servers.0.name'), $json('live.count')]);
$is('rooms to choose', true, count((array) $json('live.servers.0.rooms')) > 0);
$ask($admin, $one, 'GET');
$is('save and restart', [200, true], [$ask($admin, $one, 'PUT', '/settings', ['mark' => $json('mark'), 'restart' => true] + $json('settings')), $json('restarted')]);
sleep(3);
$is('back again', 'running', $until($one, 'running'));
// Commands
$is('commands', [200, true, []], [$ask($admin, $one, 'GET', '/commands'), $json('known'), array_values(array_filter((array) $json('lines'), fn ($line) => $line['state'] !== 'same'))]);
$mark = $json('mark');
Http::withHeaders(['x-bot-token' => $token('good')])->put("$zrzur/applications/01KG0000000000000000000001/commands", [['name' => 'left', 'description' => 'Left']]);
$ask($admin, $one, 'GET', '/commands');
$is('one too many, others missing', ['gone', 'new'], collect($json('lines'))->pluck('state')->unique()->sort()->values()->all());
$is('looked at others', [409, 'changed'], [$ask($admin, $one, 'POST', '/commands', ['mark' => 'x']), $why()]);
$is('published', [200, ['same']], [$ask($admin, $one, 'POST', '/commands', ['mark' => $mark]), collect($json('lines'))->pluck('state')->unique()->values()->all()]);

// The bot is asked
$wait = function (array $body) use ($ask, $json, $admin, $one, &$content): mixed {
    if ($ask($admin, $one, 'POST', '/ask', $body) !== 200) {
        return $content;
    }
    $id = $json('id');
    for ($i = 0; $i < 30; $i++) {
        usleep(700_000);
        $ask($admin, $one, 'GET', "/ask/$id");
        if ($json('answer')) {
            return $json('answer');
        }
    }

    return 'no answer';
};
$is('play', true, count((array) data_get($wait(['do' => 'play', 'act' => 'open']), 'commands')) > 0);
$is('play a command', true, count((array) data_get($wait(['do' => 'play', 'act' => 'command', 'name' => 'hello']), 'messages')) === 1);
$is('a message that is not there', 'gone', data_get($wait(['do' => 'send', 'message' => 'none', 'room' => '01KG0000000000000000000011']), 'wrong.kind'));
foreach ([['do' => 'eval'], ['do' => 'play'], ['do' => 'play', 'act' => 'x'], ['do' => 'send', 'room' => '../x'], ['do' => 'play', 'act' => 'write', 'content' => str_repeat('a', 2001)], ['do' => 'play', 'act' => 'command', 'options' => [['value' => str_repeat('a', 40000)]]]] as $at => $body) {
    $is("ask $at", 422, $ask($admin, $one, 'POST', '/ask', $body));
}
$is('another id', [200, null], [$ask($admin, $one, 'GET', '/ask/0123456789abcdef'), $json('answer')]);

// Data and examples
$files($one)->putContent('/data/note.json', json_encode(['t' => $token('good'), 'h' => '<b>']));
$is('data', [200, true], [$ask($admin, $one, 'GET', '/data'), in_array('note.json', array_column((array) $json('files'), 'name'), true)]);
$is('a file, without the token', [200, true], [$ask($admin, $one, 'GET', '/data/note.json'), str_contains((string) $json('text'), '<b>')]);
foreach (['settings.json', '.env', '..', 'note.json.bak'] as $name) {
    $is("no file $name", 404, $ask($admin, $one, 'GET', '/data/'.$name));
}
$is('examples', [200, 7], [$ask($admin, $one, 'GET', '/examples'), count((array) $json('examples'))]);
$is('taken', 200, $ask($admin, $one, 'POST', '/examples', ['id' => 'dice']));
$is('it is there', true, str_contains($files($one)->getContent('/commands/dice.js'), "bot.command("));
$is('nothing is written over', [409, 'file_there'], [$ask($admin, $one, 'POST', '/examples', ['id' => 'dice']), $why()]);
$is('no other file', 422, $ask($admin, $one, 'POST', '/examples', ['id' => '../bot/js/index']));
Daemon::server($one)->power('stop');
$is('stops', 'offline', $until($one, 'offline'));
$is('no pressing while off', [409, 'not_running'], [$ask($admin, $one, 'POST', '/ask', ['do' => 'play', 'act' => 'join']), $why()]);
$is('no trouble after a clean stop', [200, null], [$ask($admin, $one, 'GET', '/live'), $json('health')]);

// Started with a token that is no good any more
DB::table('server_variables')->where('server_id', $one->id)->where('variable_value', $token('good'))->update(['variable_value' => $token('wrong')]);
Daemon::server($one)->power('start');
for ($i = 0; $i < 40 && ! ($ask($admin, $one, 'GET', '/live') === 200 && $json('health')); $i++) {
    sleep(1);
}
$is('says why', 'token', $json('health.why'));
Daemon::server($one)->power('kill');

// The base again, and the work of a person beside it
$files($two)->putContent('/modules/polls.js', '// mine');
$is('update', [200, ['modules/polls.js']], [$ask($admin, $two, 'POST', '/base'), $json('aside')]);
$files($two)->deleteFiles('/', ['lib', 'modules']);
$files($two)->putContent('/index.js', 'mine()');
$is('own code is seen', [200, 'own'], [$ask($admin, $two, 'GET'), $json('base.kind')]);
$is('put in', 200, $ask($admin, $two, 'POST', '/base'));
$is('the old one stays', 'mine()', $files($two)->getContent('/'.collect($json('aside'))->first(fn ($name) => str_starts_with($name, 'index.js'))));
$is('no archive left', [], array_values(array_filter(array_column($files($two)->getDirectory('/'), 'name'), fn ($name) => str_starts_with($name, '.botsx-'))));

// An address inside that the owner did not allow
$set = Extensions::settings('botstudio');
$set->set('private_origins', '');
$ask($admin, $one, 'PUT', '/token', ['token' => $token('good')]);
$is('http only where allowed', 'address', $why());
$set->set('private_origins', $zrzur);

// The two eggs, for the owner of the panel only. Our test egg counts as the first; the second is put in and taken out again.
$eggs = function (?User $user, string $method, string $path = '') use ($app, $kernel, &$content, &$seen): int {
    $app->forgetScopedInstances();
    $request = Request::create("/api/admin/extensions/botstudio/eggs$path", $method, server: ['HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json']);
    $app->instance('request', $request);
    $app['auth']->forgetGuards();
    $user && $app['auth']->guard('web')->setUser($user->fresh());
    $answer = $kernel->handle($request);
    $seen .= $content = (string) $answer->getContent();

    return $answer->getStatusCode();
};
foreach ([['GET', ''], ['POST', '/python'], ['PUT', '/python']] as [$method, $path]) {
    $is("eggs $method: nobody", 401, $eggs(null, $method, $path));
    $is("eggs $method: no administrator", 403, $eggs($admin, $method, $path));
}
$admin->forceFill(['root_admin' => true])->save();
$had = Egg::query()->pluck('id')->all();
$is('eggs', [200, 'javascript', false], [$eggs($admin, 'GET'), $json('eggs.0.kind'), $json('eggs.0.old')]);
$is('the first is there', true, is_int($json('eggs.0.egg')));
if ($json('eggs.1.egg') === null) {
    $is('put in', 200, $eggs($admin, 'POST', '/python'));
    $new = Egg::query()->whereNotIn('id', $had)->get();
    $is('one egg, with its tag', [1, ['bot'], 'Zrzur Bot (Python)'], [$new->count(), $new->first()?->tagSlugs(), $new->first()?->name]);
    $is('not twice', [409, 'egg_there'], [$eggs($admin, 'POST', '/python'), $why()]);
    $new->first()->forceFill(['script_install' => 'echo old', 'name' => 'Mine'])->save();
    $is('one that does not bring our bot is not ours', [200, null], [$eggs($admin, 'GET'), $json('eggs.1.egg')]);
    $new->first()->forceFill(['script_install' => "cat > bot.py <<'BOT'\nold\nBOT"])->save();
    $is('an older one is seen', [200, true], [$eggs($admin, 'GET'), $json('eggs.1.old')]);
    $is('its install step is renewed, its name stays', [200, false, 'Mine'], [$eggs($admin, 'PUT', '/python'), $json('eggs.1.old'), $json('eggs.1.name')]);
    foreach ($new as $egg) {
        Pterodactyl\Models\EggVariable::query()->where('egg_id', $egg->id)->delete();
        $egg->tags()->detach();
        $egg->delete();
    }
}
$is('no other kind', 404, $eggs($admin, 'POST', '/../x'));
$admin->forceFill(['root_admin' => false])->save();

// Tokens nowhere
$is('no answer holds a token', false, str_contains($seen, 'aB3xaB3x'));
$log = ActivityLog::query()->where('timestamp', '>=', $began)->get()->toJson();
$is('no activity holds a token', false, str_contains($log, 'aB3xaB3x'));
$is('but says what was done', true, str_contains($log, 'server:botstudio.token') && str_contains($log, 'server:botstudio.settings'));
$is('nor the log of the panel', false, str_contains((string) @file_get_contents('/app/storage/logs/laravel-'.date('Y-m-d').'.log'), 'aB3xaB3x'));
$calls = Http::get("$zrzur/calls")->json();
$is('pictures are asked for without the token', [], array_values(array_filter($calls, fn ($call) => $call['method'] === 'GET' && str_starts_with($call['path'], '/files') && $call['signed'])));
$is('the pretended Zrzur was asked', true, count($calls) > 10);

echo "$asked checks, $wrong wrong\n";
exit($wrong ? 1 : 0);
