import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createServer as tcp } from 'node:net';
import { createSocket } from 'node:dgram';
import { test } from 'node:test';
import { BOT, GENERAL, LINA, LOW_ROLE, MEMBER_ROLE, MOD_ROLE, NEWS, OWNER, SAMI, SERVER, begin, folder, id, last, lib, member, pause, user } from './harness.mjs';

const to = (box, room) => box.sent.filter((one) => one.channel === room);
const calls = (box, method, part) => box.api.calls.filter((call) => call.method === method && call.path.includes(part));
const NEW = id(60);
const joins = { type: 'ServerMemberJoin', id: SERVER, user: NEW, member: member(NEW) };

// Welcome
test('welcome: greets, gives the role, says goodbye; names cannot ping anybody', async () => {
    const box = await begin({ welcome: { room: NEWS, text: 'Hi {user} ({name}) on {server}, {count}', role: LOW_ROLE, goodbye: true } }, { routes: { 'GET /users/{target}': user(NEW, { display_name: '<@everyone> **نور**' }) } });
    box.people.set(NEW, member(NEW));
    await box.push(joins);
    const [hello] = to(box, NEWS);
    assert.ok(hello.content.startsWith(`Hi <@${NEW}> (`));
    assert.ok(!hello.content.includes('<@everyone>') && !hello.content.includes(' **'));
    assert.deepEqual(calls(box, 'PATCH', `/members/${NEW}`)[0].body.roles, [LOW_ROLE]);
    await box.push({ type: 'ServerMemberLeave', id: SERVER, user: NEW, reason: 'Leave' });
    assert.equal(to(box, NEWS).length, 2);
    await box.end();
});
test('welcome: a powerful role is not given, and the page is told why', async () => {
    const box = await begin({ welcome: { room: NEWS, role: MOD_ROLE } });
    await box.push(joins);
    assert.equal(calls(box, 'PATCH', '/members/').length, 0);
    assert.match(box.bot.live.errors[0].text, /does not hand out/);
    await box.end();
});
test('welcome: a room that is gone breaks nothing', async () => {
    const box = await begin({ welcome: { room: id(999) } });
    await box.push(joins);
    assert.equal(box.sent.length, 0);
    assert.equal(box.bot.live.errors.length, 0);
    await box.end();
});

// Moderation
test('moderation: warnings are counted, the third one mutes, and the log knows', async () => {
    const box = await begin({ moderation: { log: NEWS, mute_after: 3, mute_minutes: 10 } });
    for (let time = 1; time <= 2; time++) assert.match(last(await box.command(OWNER, 'warn', { member: LINA, reason: 'spam @everyone ازعاج' })), new RegExp(`number ${time}`));
    assert.equal(calls(box, 'PATCH', `/members/${LINA}`).length, 0);
    assert.match(last(await box.command(OWNER, 'warn', { member: LINA })), /muted for 10/);
    assert.ok(calls(box, 'PATCH', `/members/${LINA}`)[0].body.timeout);
    assert.equal(to(box, NEWS).length, 3);
    assert.ok(!JSON.stringify(to(box, NEWS)[0]).includes('@everyone'));
    assert.match(last(await box.command(OWNER, 'warnings', { member: LINA })), /1\. .*spam/);
    await box.command(OWNER, 'unwarn', { member: LINA, number: 1 });
    assert.equal(box.bot.store('warnings').data[SERVER][LINA].length, 2);
    await box.command(OWNER, 'unwarn', { member: LINA });
    assert.equal(box.bot.store('warnings').data[SERVER][LINA], undefined);
    await box.end();
});
test('moderation: the order of roles counts, whatever the command allows', async () => {
    const box = await begin({ moderation: {} });
    box.people.set(SAMI, member(SAMI, { roles: [MEMBER_ROLE] }));
    assert.match(last(await box.command(LINA, 'kick', { member: SAMI })), /not below yours/);
    assert.match(last(await box.command(SAMI, 'kick', { member: OWNER })), /owner/);
    assert.match(last(await box.command(SAMI, 'kick', { member: BOT })), /to itself/);
    assert.match(last(await box.command(SAMI, 'kick', { member: SAMI })), /yourself/);
    assert.equal(calls(box, 'DELETE', '/members/').length, 0);
    await box.command(OWNER, 'kick', { member: LINA, reason: 'x' });
    assert.equal(calls(box, 'DELETE', `/members/${LINA}`).length, 1);
    await box.end();
});
test('moderation: ban also works for somebody who left, unban wants an id', async () => {
    const box = await begin({ moderation: {} });
    await box.command(OWNER, 'ban', { member: id(77), delete_days: 1 });
    assert.equal(calls(box, 'PUT', `/bans/${id(77)}`).length, 1);
    assert.match(last(await box.command(OWNER, 'unban', { id: { type: 'String', value: '../../servers/xxxxxxxxxxxx' } })), /not an id/);
    await box.command(OWNER, 'unban', { id: { type: 'String', value: id(77) } });
    assert.equal(calls(box, 'DELETE', `/bans/${id(77)}`).length, 1);
    await box.end();
});
test('moderation: clear', async () => {
    const old = [id(800), id(801)].map((one) => ({ _id: one, channel: GENERAL, author: LINA, content: 'x' }));
    const box = await begin({ moderation: {} }, { at: Date.now(), routes: { 'GET /channels/{target}/messages': old } });
    await box.command(OWNER, 'clear', { count: 2 });
    await box.end();
});

// Tickets
const ticket = async (box, who = LINA, text = 'My <@everyone> problem') => last(await box.form(who, 'ticket:form', { topic: text }));
test('tickets: the room is closed to everybody before anything is written into it', async () => {
    const box = await begin({ tickets: { team: MEMBER_ROLE, log: NEWS } });
    await box.command(OWNER, 'ticket-panel');
    assert.equal(box.sent[0].components[0].components[0].custom_id, 'ticket:open');
    assert.equal((await box.press(LINA, 'ticket:open')).at(-1).type, 'Modal');
    assert.match(await ticket(box), /Your ticket is open/);
    const work = box.api.calls.filter((call) => call.path.includes('/permissions/') || (call.method === 'POST' && /\/(channels|messages)$/.test(call.path)));
    const made = work.findIndex((call) => call.path === `/servers/${SERVER}/channels`);
    const [bot, everybody, person, team, hello] = work.slice(made + 1);
    assert.ok(bot.path.endsWith(BOT) && everybody.path.endsWith('/default') && person.path.endsWith(LINA) && team.path.endsWith(MEMBER_ROLE), JSON.stringify(work.slice(made)));
    assert.ok(hello.path.endsWith('/messages') && !JSON.stringify(hello.body.embeds).includes('<@everyone>'));
    // A second one is not opened.
    assert.match(await ticket(box), /already/);
    const [room] = Object.keys(box.bot.store('tickets').data.open);
    // A stranger cannot close it, the person can.
    assert.match(last(await box.press(SAMI, 'ticket:close', undefined, { room, can: [22] })), /Closing|team can close|deleted/);
    await box.press(LINA, 'ticket:close-now', undefined, { room });
    assert.equal(calls(box, 'DELETE', `/channels/${room}`).length, 1);
    assert.deepEqual(box.bot.store('tickets').data.open, {});
    await box.end();
});
test('tickets: pressed twice at once opens one', async () => {
    const box = await begin({ tickets: {} });
    await Promise.all([ticket(box), ticket(box)]);
    assert.equal(calls(box, 'POST', `/servers/${SERVER}/channels`).length, 1);
    await box.end();
});
test('tickets: who comes back to the server gets into the old room again', async () => {
    const box = await begin({ tickets: {} });
    await ticket(box);
    const [room] = Object.keys(box.bot.store('tickets').data.open);
    const part = `/channels/${room}/permissions/members/${LINA}`;
    const before = calls(box, 'PUT', part).length;
    assert.match(last(await box.press(LINA, 'ticket:open')), /already/);
    await pause();
    assert.equal(calls(box, 'PUT', part).length, before + 1);
});

test('tickets: when the room cannot be closed off it is taken away again', async () => {
    const box = await begin({ tickets: {} }, { routes: { [`PUT /channels/${id(700)}/permissions/default`]: () => Response.json({ type: 'MissingPermission', permission: 'ManagePermissions' }, { status: 403 }) } });
    assert.match(await ticket(box), /lacks a permission/);
    assert.equal(calls(box, 'DELETE', '/channels/').length, 1);
    assert.deepEqual(box.bot.store('tickets').data.open, {});
    await box.end();
});
test('tickets: a stranger does not close it', async () => {
    const box = await begin({ tickets: {} });
    await ticket(box);
    const [room] = Object.keys(box.bot.store('tickets').data.open);
    assert.match(last(await box.press(SAMI, 'ticket:close-now', undefined, { room })), /Only the person/);
    assert.equal(calls(box, 'DELETE', '/channels/').length, 0);
    await box.end();
});

// Roles
const panels = [{ id: 'games', name: 'ألعاب', title: 'Games', look: 'buttons', one: false, roles: [{ role: LOW_ROLE, label: 'شطرنج' }, { role: MEMBER_ROLE, label: '' }] }];
test('roles: posted, taken and put back, foreign buttons refused', async () => {
    const box = await begin({ roles: { panels } });
    assert.match(last(await box.command(OWNER, 'role-panel', { panel: 'ألعاب' })), /Posted/);
    const [first] = box.sent[0].components[0].components;
    assert.deepEqual([first.custom_id, first.label], [`role:games:${LOW_ROLE}`, 'شطرنج']);
    assert.match(last(await box.press(LINA, first.custom_id)), /You have now/);
    assert.deepEqual(calls(box, 'PATCH', `/members/${LINA}`)[0].body.roles, [LOW_ROLE]);
    assert.match(last(await box.press(LINA, first.custom_id)), /Taken off/);
    const before = calls(box, 'PATCH', '/members/').length;
    assert.match(last(await box.press(LINA, `role:games:${MOD_ROLE}`)), /out of date/);
    assert.match(last(await box.press(LINA, 'role:other:x')), /out of date/);
    assert.equal(calls(box, 'PATCH', '/members/').length, before);
    await box.end();
});
test('roles: a powerful role is never offered', async () => {
    const box = await begin({ roles: { panels: [{ id: 'a', name: 'a', roles: [{ role: MOD_ROLE }] }] } });
    assert.match(last(await box.command(OWNER, 'role-panel', { panel: 'a' })), /does not hand out/);
    assert.equal(box.sent.length, 0);
    await box.end();
});
test('roles: a menu with only one choice', async () => {
    const box = await begin({ roles: { panels: [{ ...panels[0], look: 'menu', one: true }] } });
    await box.command(OWNER, 'role-panel', { panel: 'ألعاب' });
    assert.equal(box.sent[0].components[0].components[0].max_values, 1);
    await box.choose(LINA, 'role-menu:games', [MEMBER_ROLE, LOW_ROLE, MOD_ROLE]);
    assert.deepEqual(calls(box, 'PATCH', `/members/${LINA}`)[0].body.roles, [MEMBER_ROLE]);
    await box.end();
});

// Polls
test('polls: Arabic commas, too few answers, too long ones', async () => {
    const box = await begin({ polls: {} });
    assert.match(last(await box.command(OWNER, 'poll', { question: 'متى؟', answers: 'اليوم، غدًا ؛ غدًا', hours: 4, several: true })), /in the channel/);
    const { poll } = box.sent[0];
    assert.deepEqual([poll.answers.length, poll.duration, poll.allow_multiselect], [2, 4, true]);
    assert.match(last(await box.command(OWNER, 'poll', { question: 'x', answers: 'one' })), /two to ten/);
    assert.match(last(await box.command(OWNER, 'poll', { question: 'x', answers: `a,${'b'.repeat(56)}` })), /55/);
    await box.end();
});

// Giveaways
test('giveaways: take part, leave, end by itself, also after the bot was off', async () => {
    const box = await begin({ giveaways: {} });
    assert.match(last(await box.command(OWNER, 'giveaway start', { prize: 'كتاب', time: '1h', winners: 1 })), /begun/);
    const [message] = Object.keys(box.bot.store('giveaways').data);
    assert.match(last(await box.press(LINA, 'give:join', message)), /You are in/);
    await box.press(SAMI, 'give:join', message);
    assert.match(last(await box.press(SAMI, 'give:join', message)), /no longer/);
    await box.later(5);
    assert.match(JSON.stringify(calls(box, 'PATCH', message).at(-1).body), /Take part \(1\)/);
    await box.end();
    const again = await begin({}, { place: box.place, at: Date.now() + 7_200_000 });
    await again.later(5);
    assert.match(again.sent[0].content, new RegExp(`<@${LINA}>.*كتاب`));
    await again.later(5);
    assert.equal(again.sent.length, 1);
    assert.match(last(await again.press(SAMI, 'give:join', message)), /over/);
    await again.end();
});
test('giveaways: whoever left does not win; the draw is fair and gives nobody twice', async () => {
    const box = await begin({ giveaways: {} });
    await box.command(OWNER, 'giveaway start', { prize: 'x', time: '10m', winners: 3 });
    const [message] = Object.keys(box.bot.store('giveaways').data);
    await box.press(LINA, 'give:join', message);
    await box.press(SAMI, 'give:join', message);
    box.people.delete(SAMI);
    await box.command(OWNER, 'giveaway end');
    assert.deepEqual(box.bot.store('giveaways').data[message].winners, [LINA]);
    await box.end();
    const { draw } = await import(`file:///${box.place.replaceAll('\\', '/')}/modules/giveaways.js`);
    const seen = { a: 0, b: 0, c: 0 };
    for (let at = 0; at < 3000; at++) seen[draw(['a', 'b', 'c'], 1)[0]]++;
    for (const count of Object.values(seen)) assert.ok(count > 850 && count < 1150, JSON.stringify(seen));
    assert.equal(new Set(draw(['a', 'b', 'c'], 9)).size, 3);
});

// Levels
test('levels: points once a minute, a level brings its role, bots get nothing', async () => {
    const box = await begin({ levels: { least: 100, most: 100, rewards: [{ level: 1, role: LOW_ROLE }] } });
    await box.write(LINA, 'one');
    await box.write(LINA, 'two');
    await box.write(BOT, 'mine');
    const points = box.bot.store('levels').data[SERVER];
    assert.deepEqual(points, { [LINA]: 100 });
    assert.match(box.sent[0].content, /level 1/);
    assert.deepEqual(calls(box, 'PATCH', `/members/${LINA}`)[0].body.roles, [LOW_ROLE]);
    await box.later(61);
    await box.write(LINA, 'three');
    assert.equal(points[LINA], 200);
    assert.match(JSON.stringify(await box.command(LINA, 'rank')), /Level 1, place 1/);
    assert.match(JSON.stringify(await box.command(LINA, 'top')), /200 points/);
    await box.end();
    const { needed, levelOf } = await import(`file:///${box.place.replaceAll('\\', '/')}/modules/levels.js`);
    for (let level = 0; level < 200; level++) assert.ok(levelOf(needed(level)) === level && (level === 0 || levelOf(needed(level) - 1) === level - 1), String(level));
});

// Reminders
test('reminders: set, listed, deleted, come once, also after a restart', async () => {
    const box = await begin({ reminders: { most: 2 } });
    assert.match(last(await box.command(LINA, 'remind me', { time: 'soon', text: 'x' })), /Write a time/);
    await box.command(LINA, 'remind me', { time: '10m', text: 'tea <@everyone>' });
    await box.command(LINA, 'remind me', { time: '1h', text: 'later' });
    assert.match(last(await box.command(LINA, 'remind me', { time: '1h', text: 'more' })), /already/);
    assert.match(last(await box.command(SAMI, 'remind list')), /no reminders/);
    assert.match(last(await box.command(LINA, 'remind delete', { number: 2 })), /Deleted/);
    await box.end();
    const again = await begin({}, { place: box.place, at: Date.now() + 3_600_000 });
    await again.later(5);
    await again.later(5);
    assert.equal(again.sent.length, 1);
    assert.ok(again.sent[0].content.includes('tea') && !again.sent[0].content.includes('<@everyone>'));
    await again.end();
});

// FAQ
test('faq: suggests, answers, listens for whole words only', async () => {
    const box = await begin({ faq: { listen: true, entries: [{ question: 'How do I join?', answer: 'With the address.', words: ['ip', 'كيف أدخل'] }] } });
    assert.equal((await box.suggest(LINA, 'faq', 'question', 'jo')).at(-1).choices.length, 1);
    assert.match(JSON.stringify(await box.command(LINA, 'faq', { question: 'how do i join?' })), /With the address/);
    assert.match(last(await box.command(LINA, 'faq', { question: 'zzz' })), /no answer/);
    await box.write(LINA, 'I skip this');
    assert.equal(box.sent.length, 0);
    await box.write(LINA, 'what is the IP?');
    await box.write(LINA, 'ip');
    assert.equal(box.sent.length, 1);
    await box.later(61);
    await box.write(LINA, 'مرحبا، كيف أدخل؟');
    assert.equal(box.sent.length, 2);
    await box.end();
});

// Game servers
const listen = (server) => new Promise((done) => server.listen(0, '127.0.0.1', () => done(server.address().port)));
test('servers: a Minecraft server and one of the Source kind are asked, one that is off is said to be off', async () => {
    const text = Buffer.from(JSON.stringify({ version: { name: '1.21' }, players: { online: 3, max: 20 }, description: 'ä'.repeat(200) }));
    const number = (value) => (value > 127 ? Buffer.from([(value & 127) | 128, value >> 7]) : Buffer.from([value]));
    const body = Buffer.concat([Buffer.from([0]), number(text.length), text]);
    const minecraft = tcp((socket) => {
        socket.on('error', () => {});
        socket.once('data', () => {
            const all = Buffer.concat([number(body.length), body]);
            socket.write(all.subarray(0, 50));
            setTimeout(() => socket.write(all.subarray(50)), 5);
        });
    });
    const source = createSocket('udp4');
    await new Promise((done) => source.bind(0, '127.0.0.1', done));
    source.on('message', (data, from) => {
        const head = [0xff, 0xff, 0xff, 0xff];
        if (data.length < 29) return source.send(Buffer.from([...head, 0x41, 1, 2, 3, 4]), from.port, from.address);
        source.send(Buffer.concat([Buffer.from([...head, 0x49, 17]), Buffer.from('My server\0de_dust2\0csgo\0Game\0'), Buffer.from([0, 0, 5, 16, 0, 100, 108, 0, 1]), Buffer.from('1.38\0')]), from.port, from.address);
    });
    const { ask, address } = await lib(folder(), 'game');
    assert.deepEqual(await ask({ kind: 'minecraft', address: `127.0.0.1:${await listen(minecraft)}` }), { now: 3, most: 20, version: '1.21', map: '' });
    assert.deepEqual(await ask({ kind: 'source', address: `127.0.0.1:${source.address().port}` }), { now: 5, most: 16, map: 'de_dust2', version: '1.38' });
    assert.equal(address('a b:1', 1), null);
    assert.equal(address('x:99999', 1), null);
    const garbage = tcp((socket) => socket.on('error', () => {}).end('HTTP/1.1 400 Bad Request\r\n\r\n'));
    await assert.rejects(ask({ kind: 'minecraft', address: `127.0.0.1:${await listen(garbage)}` }));

    const box = await begin({ servers: { room: NEWS, minutes: 1, servers: [{ name: 'Survival', kind: 'minecraft', address: `127.0.0.1:${minecraft.address().port}` }, { name: 'Off', kind: 'minecraft', address: '127.0.0.1:1' }] } });
    await pause(80);
    assert.match(JSON.stringify(box.sent[0].embeds), /Players: 3 of 20.*Does not answer/);
    await box.later(60);
    await pause(80);
    assert.equal(box.sent.length, 1);
    assert.ok(calls(box, 'PATCH', '/messages/').length >= 1);
    await box.end();
    minecraft.close();
    garbage.close();
    source.close();
});

// Feeds
test('feeds: the first look is silent, then every new entry comes once', async () => {
    let items = '<item><title>Old</title><guid>1</guid></item>';
    const web = createServer((ask, answer) => (ask.url === '/gone' ? answer.writeHead(404).end() : answer.end(`<rss><channel><title>Site</title>${items}</channel></rss>`)));
    const port = await listen(web);
    const box = await begin({ feeds: { minutes: 5, feeds: [{ url: `http://127.0.0.1:${port}/`, room: NEWS, text: 'New: {title}' }, { url: `http://127.0.0.1:${port}/gone`, room: NEWS }] } });
    await pause(80);
    assert.equal(box.sent.length, 0);
    items = '<item><title><![CDATA[<b>New</b> &amp; @everyone]]></title><link>https://example.com/2</link><guid>2</guid><description>&lt;p&gt;Text&lt;/p&gt;</description></item>' + items;
    await box.later(300);
    await pause(80);
    assert.equal(box.sent.length, 1);
    assert.ok(!box.sent[0].content.includes('@everyone'));
    assert.equal(box.sent[0].embeds[0].url, 'https://example.com/2');
    await box.later(300);
    await pause(80);
    assert.equal(box.sent.length, 1);
    assert.equal(box.bot.live.errors.length, 1);
    await box.end();
    web.close();
});
test('feeds: Atom, broken and hostile ones', async () => {
    const { entries } = await lib(folder(), 'feed');
    const [one] = entries('<feed><entry><title type="html">A &amp;lt;i&amp;gt;</title><link rel="self" href="https://a.b/self"/><link rel="alternate" href="https://a.b/1?x=1&amp;y=2"/><id>q</id><summary>s</summary></entry></feed>');
    assert.deepEqual([one.id, one.link, one.text], ['q', 'https://a.b/1?x=1&y=2', 's']);
    assert.deepEqual(entries('<item><title>x'), []);
    assert.equal(entries('<item><link>javascript:alert(1)</link><title>t</title></item>')[0].link, '');
    const began = Date.now();
    entries('<item>'.repeat(300_000));
    entries(`<item>${'<title '.repeat(200_000)}</item>`);
    entries(`<item><title>${'<'.repeat(500_000)}</title></item>`);
    assert.ok(Date.now() - began < 1500, `${Date.now() - began} ms`);
});

test('modules.json says the same about intents and rights as the modules', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    const list = JSON.parse(readFileSync(`${process.env.BOT_EXTENSION}/resources/bot/modules.json`, 'utf8'));
    const place = folder();
    assert.deepEqual(Object.keys(list).sort(), readdirSync(`${place}/modules`).map((name) => name.slice(0, -3)).sort());
    for (const [name, about] of Object.entries(list)) {
        const { default: module } = await import(`file:///${place.replaceAll('\\', '/')}/modules/${name}.js`);
        assert.deepEqual(Object.keys(about.fields).sort(), Object.keys(module.defaults).sort(), name);
        for (const [field, one] of Object.entries(about.fields)) assert.deepEqual(one.default, module.defaults[field], `${name}.${field}`);
        const full = module.needs({ ...module.defaults, ...Object.fromEntries(Object.entries(about.fields).filter(([, one]) => one.needs).map(([field, one]) => [field, one.kind === 'switch' ? true : one.kind === 'list' ? [{}] : 'x'])) });
        const said = { intents: [...(about.intents ?? [])], rights: [...about.rights] };
        for (const one of Object.values(about.fields)) {
            said.intents.push(...(one.needs?.intents ?? []));
            said.rights.push(...(one.needs?.rights ?? []));
        }
        assert.deepEqual([...new Set(said.intents)].sort(), [...(full.intents ?? [])].sort(), name);
        assert.deepEqual([...new Set(said.rights)].sort(), [...full.rights].sort(), name);
        const base = module.needs(module.defaults);
        assert.deepEqual([...(about.intents ?? [])].sort(), [...(base.intents ?? [])].sort(), name);
        assert.deepEqual([...about.rights].sort(), [...base.rights].sort(), name);
    }
});
