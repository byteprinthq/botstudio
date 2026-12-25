import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { BOT, GENERAL, LINA, MOD_ROLE, SERVER, TOKEN, begin, folder, last, lib, pause, ready } from './harness.mjs';

test('starts with nothing switched on, registers its command once and not again', async () => {
    const box = await begin();
    const put = () => box.api.calls.filter((call) => call.method === 'PUT');
    assert.equal(put().length, 1);
    assert.deepEqual(put()[0].body.map((one) => one.name), ['hello']);
    assert.match(last(await box.command(LINA, 'hello')), /Hello, Lina!/);
    await box.end();
    const again = await begin({}, { place: box.place });
    assert.equal(again.api.calls.filter((call) => call.method === 'PUT').length, 0);
    await again.end();
});

test('live.json holds rooms, roles and numbers, and neither the token nor messages', async () => {
    const box = await begin({ welcome: { room: GENERAL } });
    await box.write(LINA, 'a very private sentence');
    await box.command(LINA, 'hello');
    await box.later(10);
    // On a busy computer the file is written later than the clock says.
    await box.bot.live.save(box.bot);
    const live = box.read('live');
    assert.equal(live.servers[0].id, SERVER);
    assert.ok(live.servers[0].rooms.some((room) => room.id === GENERAL));
    assert.ok(live.servers[0].roles.some((role) => role.name === 'Chess' && role.can));
    assert.equal(live.numbers.answers, 1);
    assert.deepEqual(live.modules, ['welcome', 'hello']);
    await box.end();
    for (const file of readdirSync(join(box.place, 'data'))) {
        const text = readFileSync(join(box.place, 'data', file), 'utf8');
        assert.ok(!text.includes(TOKEN) && !text.includes('private sentence'), file);
    }
    assert.equal(box.read('live').stopped, true);
});

test('missing rights are named for each server', async () => {
    const packet = ready();
    packet.servers[0].roles[MOD_ROLE].permissions.a = 0;
    const box = await begin({ polls: {}, moderation: {} }, { packet });
    assert.deepEqual(box.bot.live.read(box.bot).servers[0].missing.sort(), ['BanMembers', 'CreatePolls', 'KickMembers', 'ManageMessages', 'ModerateMembers']);
    await box.end();
});

test('a module without its intent stays asleep, the others run', async () => {
    const box = await begin({ welcome: {}, polls: {} }, { without: ['GuildMembers'] });
    assert.deepEqual(box.bot.asleep, [{ id: 'welcome', intents: ['GuildMembers'] }]);
    assert.ok(box.bot.modules.some((one) => one.id === 'polls'));
    await box.end();
});

test('the refusal of Zrzur is understood', async () => {
    const { refusedIn } = await lib(folder(), 'run');
    assert.deepEqual(refusedIn('Disallowed intents: PRESENCE (switched on: MESSAGE_CONTENT)'), ['GuildPresences']);
    assert.deepEqual(refusedIn('Disallowed intents: MESSAGE_CONTENT, SERVER_MEMBERS'), ['MessageContent', 'GuildMembers']);
    assert.deepEqual(refusedIn('something else'), []);
});

test('broken settings: the last good ones are used', async () => {
    const box = await begin({ polls: {} });
    await box.end();
    writeFileSync(join(box.place, 'settings.json'), '{"modules": {"polls"');
    const again = await begin({}, { place: box.place });
    assert.ok(again.bot.modules.some((one) => one.id === 'polls'));
    assert.match(again.bot.settings.trouble, /cannot be read/);
    await again.end();
});

test('settings of the wrong kind are left out', async () => {
    const { fill } = await lib(folder(), 'settings');
    assert.deepEqual(fill({ a: 1, b: [], c: 'x' }, { a: 'no', b: { length: 5 }, c: 'y', d: 1 }), { a: 1, b: [], c: 'y' });
});

test('a broken file of the memory is put aside, not overwritten', async () => {
    const place = folder();
    const { createStores } = await lib(place, 'store');
    const first = createStores(place);
    first.open('levels').data.a = 1;
    await first.open('levels').now();
    writeFileSync(join(place, 'data', 'levels.json'), '{"a":');
    const real = console.error;
    console.error = () => {};
    const second = createStores(place);
    assert.deepEqual(second.open('levels').data, {});
    console.error = real;
    assert.ok(readdirSync(join(place, 'data')).some((name) => name.startsWith('levels.broken-')));
    assert.throws(() => second.open('../x'));
});

test('an error in a command: the person gets a sentence, the page gets file and line, the token stays hidden', async () => {
    const place = folder({ modules: {} });
    writeFileSync(join(place, 'commands', 'bad.js'), `export default { commands: () => [{ name: 'bad', description: 'x' }], start(bot) { bot.command('bad', async () => {\nthrow new Error('oh ${TOKEN}'); }); } };`);
    writeFileSync(join(place, 'commands', 'worse.js'), 'export default {{');
    const real = console.error;
    console.error = () => {};
    const box = await begin({}, { place });
    assert.match(last(await box.command(LINA, 'bad')), /went wrong/);
    const [wrong] = box.bot.live.errors;
    assert.equal(wrong.file, 'commands/bad.js');
    assert.equal(wrong.line, 2);
    assert.match(wrong.text, /oh \[token\]/);
    assert.ok(!box.said.join().includes(TOKEN));
    await box.end();
    console.error = real;
});

test('a fault of the connection is told in words', async () => {
    const { whatHappened } = await lib(folder(), 'trouble');
    const what = whatHappened({ type: 'server', data: { type: 'DatabaseError' } });
    assert.deepEqual([what.kind, what.text], ['away', 'The connection to Zrzur reports a fault: DatabaseError']);
    assert.equal(whatHappened({ type: 'socket', error: { message: '' } }).text, 'The connection to Zrzur reports a fault: socket');
    const cut = Object.assign(new TypeError('fetch failed'), { stack: 'TypeError: fetch failed\n    at node:internal/deps/undici/undici:1:1' });
    assert.equal(whatHappened(cut).kind, 'away');
    assert.equal(whatHappened('plain').text, 'plain');
});

test('taken off a server: the page does not list it any more', async () => {
    const box = await begin({ polls: {} });
    assert.equal(box.bot.live.read(box.bot).count, 1);
    await box.push({ type: 'ServerMemberLeave', id: SERVER, user: BOT, reason: 'Kick' });
    await pause();
    assert.deepEqual([box.bot.live.read(box.bot).count, box.bot.room(GENERAL)], [0, undefined]);
});

test('a missing right is told in words', async () => {
    const box = await begin({ polls: {} }, { routes: { 'POST /channels/{target}/messages': () => Response.json({ type: 'MissingPermission', permission: 'CreatePolls' }, { status: 403 }) } });
    assert.match(last(await box.command(LINA, 'poll', { question: 'x', answers: 'a, b' })), /lacks a permission/);
    assert.match(box.bot.live.errors[0].detail + box.bot.live.errors[0].text, /CreatePolls/);
    await box.end();
});

test('every sentence that the code asks for exists', async () => {
    const place = folder();
    const all = JSON.parse(readFileSync(join(place, 'words', 'en.json'), 'utf8'));
    for (const part of ['lib', 'modules'])
        for (const file of readdirSync(join(place, part)))
            for (const [, key] of readFileSync(join(place, part, file), 'utf8').matchAll(/(?:\bt|say|describe|whisper\(i, t)\(\s*'([\w.-]+)'/g)) if (!key.startsWith('ticket.open\'')) assert.ok(all[key] || key === 'ticket.open', `${file}: ${key}`);
    assert.ok(existsSync(place));
    await pause(0);
});

test('times, also in Arabic', async () => {
    const { seconds, plain, cut, put } = await lib(folder(), 'text');
    assert.equal(seconds('2h 30m'), 9000);
    assert.equal(seconds('٣ي'), 3 * 86_400);
    assert.equal(seconds('5'), null);
    assert.equal(seconds('0m'), null);
    assert.ok(!plain('<@everyone> **x**').includes('<@'));
    assert.equal(cut('ab👨‍👩‍👧cdef', 5).endsWith('...'), true);
    assert.equal(put('{user} {toString} {x}', { user: 'a{x}' }), 'a{x} {toString} {x}');
});
