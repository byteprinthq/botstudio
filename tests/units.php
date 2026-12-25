<?php
// Without a panel: php tests/units.php
declare(strict_types=1);

namespace Illuminate\Http {
    class JsonResponse {}
}
namespace {
    function trans(string $key): string
    {
        return $key;
    }
    foreach (['Refused', 'Machine', 'Tar', 'Outside', 'Modules', 'Settings', 'Base', 'Leaks', 'Live', 'Health', 'Platform', 'Commands', 'Mail'] as $class) {
        // The machine is a folder in memory here.
        $class === 'Machine' ? require __DIR__.'/machine.php' : require __DIR__."/../php/$class.php";
    }
    // Leaks names the variable by this constant.
    eval('namespace BotStudio; final class Bot { const TOKEN = "ZRZUR_BOT_TOKEN"; }');

    $wrong = $asked = 0;
    $is = function (string $what, mixed $want, mixed $got) use (&$wrong, &$asked): void {
        $asked++;
        if ($want !== $got) {
            $wrong++;
            echo "WRONG $what: wanted ", json_encode($want), ', got ', json_encode($got), "\n";
        }
    };
    $no = function (callable $what): ?string {
        try {
            $what();

            return null;
        } catch (BotStudio\Refused $no) {
            return $no->key;
        }
    };

    // Rights and intents, the same cases as the browser
    foreach (json_decode((string) file_get_contents(__DIR__.'/needs.json'), true) as $at => $case) {
        $got = BotStudio\Modules::needs($case['modules']);
        sort($got['rights']);
        sort($case['rights']);
        $is("needs $at", [$case['rights'], $case['intents'], $case['number']], [$got['rights'], $got['intents'], $got['number']]);
    }

    // What a form sends
    $clean = fn (array $modules) => BotStudio\Modules::clean($modules);
    $is('emptied by the person, as the panel hands it in, stays empty', '', $clean(['welcome' => ['on' => true, 'goodbye_text' => null]])['welcome']['goodbye_text']);
    $room = '01J00000000000000000000000';
    $got = $clean(['welcome' => ['on' => true, 'room' => $room, 'text' => "  أهلًا <b>{user}</b>\r\nzwei ", 'colour' => '#ABCDEF', 'evil' => 1], 'other' => ['on' => true]]);
    $is('only known parts', ['welcome'], array_keys($got));
    $is('unknown fields go', false, isset($got['welcome']['evil']));
    $is('text as written', "أهلًا <b>{user}</b>\nzwei", $got['welcome']['text']);
    $is('colour', '#abcdef', $got['welcome']['colour']);
    foreach ([
        ['welcome', ['room' => 'x'], 'field'], ['welcome', ['room' => ['a']], 'field'], ['welcome', ['card' => 1], 'field'], ['welcome', ['text' => str_repeat('ا', 1501)], 'field_long'],
        ['welcome', ['text' => "a\0b"], 'field'], ['welcome', ['title' => "a\nb"], 'field'], ['welcome', ['colour' => 'red;}'], 'field'], ['moderation', ['mute_after' => 51], 'field_number'],
        ['moderation', ['mute_after' => '3'], 'field_number'], ['polls', ['hours' => 5], 'field'], ['polls', ['hours' => '24'], 'field'],
        ['feeds', ['feeds' => [['url' => 'javascript:alert(1)', 'room' => $room]]], 'field_url'], ['feeds', ['feeds' => [['url' => 'file:///etc/passwd', 'room' => $room]]], 'field_url'],
        ['feeds', ['feeds' => ['a' => []]], 'field'], ['feeds', ['feeds' => [1]], 'field'], ['feeds', ['feeds' => array_fill(0, 26, [])], 'field'],
        ['feeds', ['feeds' => [['url' => 'https://a.example/f']]], 'field_empty'], ['roles', ['panels' => [['name' => 'x', 'roles' => []]]], 'field_empty'],
        ['levels', ['quiet' => array_fill(0, 51, $room)], 'field'], ['faq', ['entries' => [['question' => 'a', 'answer' => 'b', 'words' => ["a\nb"]]]], 'field'],
    ] as [$part, $options, $why]) {
        $is("refuses $part ".substr((string) json_encode($options), 0, 60), $why, $no(fn () => $clean([$part => ['on' => true] + $options])));
    }
    $is('a part that is off may be half done', null, $no(fn () => $clean(['feeds' => ['on' => false, 'feeds' => [['url' => '']]]])));
    $rows = $clean(['roles' => ['on' => false, 'panels' => [['id' => 'abc'], ['id' => 'abc'], ['id' => '../x'], []]]])['roles']['panels'];
    $is('a panel keeps its id', 'abc', $rows[0]['id']);
    $is('ids are not given twice', 4, count(array_unique(array_column($rows, 'id'))));
    $is('ids fit the bot', true, array_all($rows, fn ($row) => preg_match('/^[a-z0-9]{1,20}$/', $row['id']) === 1));

    // settings.json
    $machine = new BotStudio\Machine(['settings.json' => '{"mine":{"a":1},"modules":{"another":{"on":true},"welcome":{"on":true,"text":5}}}']);
    $settings = BotStudio\Settings::read($machine);
    $shown = $settings->shown();
    $is('a wrong kind shows the default', BotStudio\Modules::all()['welcome']['fields']['text']['default'], $shown['modules']['welcome']['text']);
    $written = json_decode($settings->with($shown), true);
    $is('what we do not know stays', [['a' => 1], ['on' => true]], [$written['mine'], $written['modules']['another']]);
    $broken = BotStudio\Settings::read(new BotStudio\Machine(['settings.json' => '{oops']));
    $is('broken file', [true, 'en'], [$broken->broken, $broken->shown()['language']]);
    $is('no file', ['', false], [BotStudio\Settings::read(new BotStudio\Machine([]))->mark, BotStudio\Settings::read(new BotStudio\Machine([]))->broken]);
    $is('huge file', 'settings_large', $no(fn () => BotStudio\Settings::read(new BotStudio\Machine(['settings.json' => str_repeat(' ', 600000)]))));
    $is('its own output is read again', $shown, BotStudio\Settings::read(new BotStudio\Machine(['settings.json' => $settings->with($shown)]))->shown());

    // The base
    $machine = new BotStudio\Machine([]);
    $is('nothing yet', 'empty', BotStudio\Base::kind($machine));
    $is('nothing set aside', [], BotStudio\Base::put($machine));
    $is('now ours', ['ours', false], [BotStudio\Base::kind($machine), BotStudio\Base::old($machine)]);
    $is('names', [true, true, false], [isset($machine->files['package.json']), isset($machine->files['.gitignore']), isset($machine->files['npm-package.json'])]);
    $machine->files['settings.json'] = '{"language":"ar"}';
    $machine->files['modules/polls.js'] = '// mine';
    unset($machine->files['commands/hello.js'], $machine->files['modules/faq.js']);
    $machine->files['commands/own.js'] = '// own';
    $old = (string) $machine->files['modules/levels.js'];
    $list = json_decode($machine->files['lib/base.json'], true);
    $machine->files['modules/levels.js'] = '// as an older base brought it';
    $list['files']['modules/levels.js'] = hash('sha256', '// as an older base brought it');
    $list['version'] = 0;
    $machine->files['lib/base.json'] = json_encode($list);
    $is('an old one is seen', true, BotStudio\Base::old($machine));
    $is('changed files stay', ['modules/polls.js'], BotStudio\Base::put($machine));
    $is('renewed', [$old, '// mine', '{"language":"ar"}', '// own', true, false, false], [$machine->files['modules/levels.js'], $machine->files['modules/polls.js'], $machine->files['settings.json'], $machine->files['commands/own.js'], isset($machine->files['modules/faq.js']), isset($machine->files['commands/hello.js']), BotStudio\Base::old($machine)]);
    $machine = new BotStudio\Machine(['index.js' => 'mine()', 'package.json' => '{}', 'README.md' => 'my notes', '.env' => 'A=1']);
    // Cut off after every single file, new or as an update: the next press brings the rest, and nothing counts as changed by a person.
    $good = true;
    foreach ([[], ['index.js' => 'old', 'lib/bot.js' => 'old', 'modules/polls.js' => 'old', 'lib/base.json' => json_encode(['version' => 0, 'files' => ['index.js' => hash('sha256', 'old'), 'lib/bot.js' => hash('sha256', 'old'), 'modules/polls.js' => hash('sha256', 'old')]])]] as $start) {
        $whole = new BotStudio\Machine($start);
        BotStudio\Base::put($whole);
        for ($after = 0; $after < 60; $after++) {
            $half = new BotStudio\Machine($start);
            $half->cut = $after;
            try {
                BotStudio\Base::put($half);
            } catch (RuntimeException) {
                $good = $good && (BotStudio\Base::kind($half) !== 'ours' || BotStudio\Base::old($half));
            }
            $half->cut = null;
            $good = $good && BotStudio\Base::put($half) === [];
            foreach ($whole->files as $path => $data) {
                $good = $good && (($half->files[$path] ?? null) === $data || str_starts_with((string) $path, 'commands/') || $path === 'README.md');
            }
        }
    }
    $is('cut off in the middle', true, $good);
    $is('own code', 'own', BotStudio\Base::kind($machine));
    $aside = BotStudio\Base::put($machine);
    $is('own code is set aside', [2, 'mine()', 'my notes', 'A=1'], [count($aside), $machine->files[$aside[0]], $machine->files['README.md'], $machine->files['.env']]);
    $is('a folder in the way', 'folder_in_way', $no(fn () => BotStudio\Base::put(new BotStudio\Machine(['index.js/a' => '1']))));
    $is('python', 'python', BotStudio\Base::kind(new BotStudio\Machine(['zrzur.py' => '', 'bot.py' => ''])));
    $is('images', [true, true, false, false], array_map(BotStudio\Base::runs(...), ['ghcr.io/pterodactyl/yolks:nodejs_24', 'node:22-alpine', 'ghcr.io/pterodactyl/yolks:nodejs_18', 'ghcr.io/pterodactyl/yolks:python_3.13']));

    // Tokens. Made up here, of nobody.
    $token = 'zrzur_bot_01J00000000000000000000000.'.str_repeat('aB3_-x', 8);
    $is('token shape', [true, false, false, false], array_map(BotStudio\Platform::looksLikeToken(...), [$token, "$token\n", 'zrzur_bot_x', str_repeat('a', 5000)]));
    $machine = new BotStudio\Machine(['.env' => "A=1\nexport ZRZUR_BOT_TOKEN=\"$token\"\nB=2\n", 'src/bot.js' => "login('$token')", 'node_modules/x/a.js' => $token, 'big.log' => str_repeat($token, 5000), 'ok.js' => str_repeat('hello ', 50), 'data.bin' => str_repeat($token, 2)]);
    $found = BotStudio\Leaks::find($machine);
    sort($found['found']);
    $is('files with a token', ['.env', 'src/bot.js'], $found['found']);
    $is('taken out of .env', "A=1\nB=2\n", BotStudio\Leaks::without($machine->files['.env']));
    $is('many files', false, BotStudio\Leaks::find(new BotStudio\Machine(array_combine(array_map(fn ($n) => "f$n.js", range(1, 70)), array_fill(0, 70, str_repeat('x', 100)))))['all']);
    $is('hidden in lines', false, str_contains(BotStudio\Leaks::hide("Error with $token here, password=hunter2"), 'aB3_') || str_contains(BotStudio\Leaks::hide('password=hunter2'), 'hunter2'));
    $json = BotStudio\Leaks::hide((string) json_encode(['text' => 'my password: abc', 'token' => 'xyz', 'key' => 5]));
    $is('hidden in JSON, which stays readable', ['text' => 'my password: [hidden]', 'token' => '[hidden]', 'key' => 5], json_decode($json, true));

    // live.json, written by anybody
    $live = BotStudio\Live::read(new BotStudio\Machine(['data/live.json' => json_encode(['at' => 5, 'count' => -4, 'ping' => 1e300, 'modules' => ['polls', '<b>', 7], 'minutes' => 'x', 'errors' => [['text' => "at $token", 'kind' => ['x']], 3], 'servers' => [['id' => 'bad'], ['id' => $room, 'name' => '<img>', 'roles' => [['id' => $room, 'name' => 'r', 'can' => 'yes']]]]])]));
    $is('numbers in bounds', [0, 1000000000000000, ['polls'], []], [$live['count'], $live['ping'], $live['modules'], $live['minutes']]);
    $is('no token in errors', 'at [token]', $live['errors'][0]['text']);
    $is('only real servers', [1, '<img>', false], [count($live['servers']), $live['servers'][0]['name'], $live['servers'][0]['roles'][0]['can']]);
    foreach (['', '[]', 'null', '{"at":"x"}', str_repeat('[', 5000)] as $odd) {
        $is('odd live.json', null, BotStudio\Live::read(new BotStudio\Machine(['data/live.json' => $odd])));
    }

    // The console
    $why = fn (string ...$lines) => BotStudio\Health::look($lines)['why'] ?? null;
    $is('health', ['no_token', 'package', 'memory', null, null], [$why('There is no token yet. Open'), $why('x', "Error: Cannot find module 'a'"), $why('FATAL ERROR: JavaScript heap out of memory'), $why('all well'), $why('TypeError: old', 'Mia is online in 2 servers')]);

    // Addresses inside
    foreach (['127.0.0.1', '10.0.0.1', '172.18.0.2', '192.168.1.1', '169.254.169.254', '::1', '::ffff:10.0.0.1', '100.64.0.1', '0.0.0.0', 'fe80::1', '224.0.0.1'] as $inside) {
        $is("inside $inside", false, BotStudio\Outside::isPublic($inside));
    }

    // What was put together on the page
    $own = fn (array $given) => BotStudio\Modules::clean(['own' => $given + ['on' => true]])['own'];
    $button = ['label' => 'Go', 'do' => 'link', 'url' => 'https://a.example', 'id' => 'b1'];
    $made = $own(['messages' => [['id' => 'm1', 'name' => 'Rules', 'content' => '<b>قوانين</b>', 'buttons' => [$button]]]])['messages'][0];
    $is('ids stay', ['m1', 'b1', '<b>قوانين</b>'], [$made['id'], $made['buttons'][0]['id'], $made['content']]);
    $is('only what is seen has to be filled in', null, $no(fn () => $own(['messages' => [['name' => 'a', 'buttons' => [['do' => 'role', 'label' => 'x', 'role' => '01J00000000000000000000000']]]]])));
    $is('a button without its role', 'field_empty', $no(fn () => $own(['messages' => [['name' => 'a', 'buttons' => [['do' => 'role', 'label' => 'x']]]]])));
    $is('a button to nowhere', 'field_url', $no(fn () => $own(['messages' => [['name' => 'a', 'buttons' => [['url' => 'javascript:alert(1)'] + $button]]]])));
    $is('names of commands', [null, null, 'field_slug', 'field_slug', 'field_empty'], array_map(fn (string $name) => $no(fn () => $own(['commands' => [['name' => $name, 'about' => 'x']]])), ['hug', 'قوانين', 'Hug', 'two words', '']));
    $is('too many', 'field', $no(fn () => $own(['forms' => array_fill(0, 26, ['name' => 'a'])])));
    $is('no way out of the ids', 'field', $no(fn () => $own(['commands' => [['name' => 'a', 'about' => 'x', 'do' => 'message', 'message' => '../x']]])));
    $is('one name once', ['field_twice', 'field_twice'], [$no(fn () => $own(['commands' => [['name' => 'a', 'about' => 'x'], ['name' => 'a', 'about' => 'y']]])), $no(fn () => $own(['commands' => [['name' => 'a', 'about' => 'x', 'options' => [['name' => 'n', 'about' => 'x'], ['name' => 'n', 'about' => 'y']]]]]))]);

    // Commands: what Zrzur fills in is no difference
    $code = [['from' => 'polls', 'json' => ['name' => 'poll', 'description' => 'Ask', 'options' => [['type' => 'String', 'name' => 'q', 'description' => 'Q', 'required' => true]]]], ['from' => 'own', 'json' => ['name' => 'hug', 'description' => 'New words']]];
    $known = [['_id' => 'X', 'application_id' => 'Y', 'version' => '7', 'type' => 'ChatInput', 'description' => 'Ask', 'name' => 'poll', 'nsfw' => false, 'default_member_permissions' => null, 'name_localizations' => [], 'options' => [['description' => 'Q', 'name' => 'q', 'type' => 'String', 'required' => true, 'autocomplete' => false]]], ['name' => 'hug', 'type' => 'ChatInput', 'description' => 'Old words'], ['name' => 'left', 'type' => 'User']];
    $is('commands', ['poll' => 'same', 'hug' => 'changed', 'left' => 'gone'], array_column(BotStudio\Commands::compare($code, $known), 'state', 'name'));
    $is('commands, none known', ['new', 'new'], array_column(BotStudio\Commands::compare($code, []), 'state'));
    $machine = new BotStudio\Machine(['data/commands.json' => '{"commands":[{"from":"x","json":{"name":"a","name_localizations":{},"options":[{"name":"b","name_localizations":{},"choices":[{"name":"c","value":0}]}]}},{"from":1,"json":{"name":5}},7]}']);
    $is('an empty {} does not become []', '[{"name":"a","options":[{"name":"b","choices":[{"name":"c","value":0}]}]}]', json_encode(array_column(BotStudio\Commands::inCode($machine) ?? [], 'json')));
    $is('no commands yet', null, BotStudio\Commands::inCode(new BotStudio\Machine(['a' => ''])));
    $is('the mark follows the commands', false, BotStudio\Commands::mark($code) === BotStudio\Commands::mark([$code[0]]));
    echo $asked - $wrong, " of $asked right\n";
    exit($wrong ? 1 : 0);
}
