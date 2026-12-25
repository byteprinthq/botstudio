import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { GENERAL, LINA, LOW_ROLE, MOD_ROLE, NEWS, OWNER, begin, folder, last, lib, pause } from './harness.mjs';

const messages = [
    { id: 'rules', name: 'Rules', content: 'Hello {user}', embeds: [{ title: 'Rules of {server}', text: 'Be kind', colour: '#a03058', fields: [{ name: 'One', value: 'First, {name}', inline: true }, { name: '', value: 'left out' }] }],
      layout: [{ kind: 'text', text: '# {server}' }, { kind: 'line' }, { kind: 'section', text: 'With picture', image: 'https://example.com/a.png' }], accent: '#112233',
      buttons: [{ id: 'b1', label: 'Chess', do: 'role', role: LOW_ROLE }, { id: 'b2', label: 'Mods', do: 'role', role: MOD_ROLE }, { id: 'b3', label: 'Apply', do: 'form', form: 'apply' }, { id: 'b4', label: 'Site', do: 'link', url: 'https://example.com' }, { id: 'b5', label: 'Lost', do: 'message', message: 'nothing' }, { id: 'b6', label: 'Six', do: 'message', message: 'two' }],
      menu: [{ id: 'm1', label: 'Two', do: 'message', message: 'two' }], menu_hint: 'Choose' },
    { id: 'two', name: 'Two', content: 'Second for {name}' },
];
const forms = [{ id: 'apply', name: 'Apply', title: 'Join the team', room: NEWS, thanks: 'Thanks {name}', questions: [{ label: 'Why?', long: true, must: true }, { label: 'Age', long: false, must: false }] }];
const commands = [
    { id: 'c1', name: 'rules', about: 'The rules', do: 'message', message: 'rules', private: false, texts: [{ language: 'ar', name: 'القوانين', about: 'قوانين الخادم' }] },
    { id: 'c2', name: 'hug', about: 'Hug somebody', do: 'text', text: '{name} hugs {who}: {why}', private: false, rights: 'ManageMessages', options: [{ name: 'why', about: 'Why', kind: 'String', must: false, choices: ['because'] }, { name: 'who', about: 'Whom', kind: 'User', must: true }] },
];
const own = { messages, forms, commands };

test('own: a message in the form that goes to Zrzur, with its values', async () => {
    const box = await begin({ own });
    const [answer] = await box.command(LINA, 'rules');
    const { data } = answer;
    assert.equal(data.content, `Hello <@${LINA}>`);
    assert.equal(data.ephemeral ?? false, false);
    assert.equal(data.embeds[0].title, 'Rules of Zrzur HQ');
    assert.deepEqual(data.embeds[0].fields, [{ name: 'One', value: 'First, Lina', inline: true }]);
    const [box0, row1, row2, menu] = data.components;
    assert.deepEqual(box0.components.map((one) => one.type), ['Text', 'Separator', 'Section']);
    assert.equal(box0.accent, '#112233');
    assert.equal(row1.components.length, 5);
    assert.deepEqual(row1.components[3], { type: 'Button', label: 'Site', style: 'Link', url: 'https://example.com' });
    assert.equal(row2.components[0].custom_id, 'own:rules:b6');
    assert.equal(menu.components[0].options[0].value, 'm1');
    await box.end();
});

test('own: buttons and menus do what was set, and what is gone is said', async () => {
    const box = await begin({ own });
    assert.match(last(await box.press(LINA, 'own:rules:b1')), /You have now/);
    assert.match(last(await box.press(LINA, 'own:rules:b1')), /Taken off/);
    // A role with power is never handed out by a button.
    assert.doesNotMatch(last(await box.press(LINA, 'own:rules:b2')), /You have now/);
    // Zrzur lets nobody but the owner change the roles of the owner, who is the first to try a button.
    assert.match(last(await box.press(OWNER, 'own:rules:b1')), /owner of the server/);
    assert.match(last(await box.press(LINA, 'own:rules:b5')), /no longer/);
    assert.match(last(await box.press(LINA, 'own:rules:zzz')), /no longer/);
    assert.equal(last(await box.choose(LINA, 'own-menu:rules', ['m1'])), 'Second for Lina');
    await box.end();
});

test('own: a form goes into its room, without pinging anybody', async () => {
    const box = await begin({ own });
    assert.equal((await box.press(LINA, 'own:rules:b3')).at(-1).modal.custom_id, 'own-form:apply');
    assert.equal(last(await box.form(LINA, 'own-form:apply', { q0: 'I am <@everyone>', q1: '' })), 'Thanks Lina');
    const card = box.sent.at(-1);
    assert.equal(card.channel, NEWS);
    assert.doesNotMatch(card.embeds[0].fields[0].value, /<@everyone>/);
    await box.end();
});

test('own: commands with rights, languages and choices; what is filled in lands in the text', async () => {
    const box = await begin({ own });
    const list = box.read('commands').commands.filter((one) => one.from === 'own').map((one) => one.json);
    assert.equal(list[0].name_localizations.ar, 'القوانين');
    assert.equal(list[1].default_member_permissions, 2 ** 23);
    assert.deepEqual(list[1].options.map((one) => one.name), ['who', 'why']);
    assert.deepEqual(list[1].options[1].choices, [{ name: 'because', value: 'because' }]);
    assert.equal(last(await box.command(OWNER, 'hug', { who: LINA, why: '@everyone {server}' })).replaceAll('\u200b', ''), `user02 hugs <@${LINA}>: @everyone {server}`);
    await box.end();
});

test('own: the page sends a message into a room', async () => {
    const box = await begin({ own });
    assert.ok((await box.bot.post('two', GENERAL)).message);
    assert.equal(box.sent.at(-1).channel, GENERAL);
    await assert.rejects(box.bot.post('none', GENERAL), (error) => error.known === 'gone');
    await assert.rejects(box.bot.post('two', LINA), (error) => error.known === 'gone');
    await box.end();
});

test('play: the real modules on a server that exists only here', async () => {
    const place = folder({ modules: { own: { on: true, ...own }, tickets: { on: true }, moderation: { on: true, log: NEWS }, welcome: { on: true, room: GENERAL }, polls: { on: true } } });
    cpSync(join(process.env.BOT_EXTENSION, 'resources', 'play', 'play.js'), join(place, 'lib', 'play.js'));
    const { play } = await import(pathToFileURL(join(place, 'lib', 'play.js')).href);
    let seen = await play(place, { act: 'open' });
    assert.ok(seen.commands.some((one) => one.name === 'hug'));
    assert.deepEqual(seen.asleep, []);
    seen = await play(place, { act: 'command', name: 'rules' });
    assert.equal(seen.messages.at(-1).components.length, 4);
    seen = await play(place, { act: 'press', message: seen.messages.at(-1).id, custom: 'own:rules:b1', as: 'member' });
    assert.match(seen.messages.at(-1).content, /You have now/);
    assert.equal(seen.messages.at(-1).private, true);
    seen = await play(place, { act: 'press', message: seen.messages[0].id, custom: 'own:rules:b3' });
    assert.equal(seen.modal.title, 'Join the team');
    seen = await play(place, { act: 'form', custom: seen.modal.custom_id, fields: { q0: 'x', q1: '3' } });
    assert.ok(seen.messages.some((one) => one.channel === NEWS));
    assert.equal(seen.modal, null);
    seen = await play(place, { act: 'command', name: 'ticket-panel' });
    seen = await play(place, { act: 'press', custom: 'ticket:open', as: 'member' });
    seen = await play(place, { act: 'form', custom: 'ticket:form', fields: { topic: 'Help me' }, as: 'member' });
    assert.ok(seen.rooms.some((one) => one.name === 'ticket-0001'), JSON.stringify(seen.notes));
    const lina = seen.people.find((one) => one.name === 'Lina').id;
    assert.equal((await play(place, { act: 'command', name: 'warn', as: 'member', options: [{ name: 'member', type: 'User', value: lina }] })).refused, true);
    seen = await play(place, { act: 'command', name: 'warn', options: [{ name: 'member', type: 'User', value: lina }, { name: 'reason', type: 'String', value: 'spam' }] });
    assert.ok(seen.messages.some((one) => one.private && /is warned/.test(one.content)));
    seen = await play(place, { act: 'join' });
    assert.match(seen.messages.at(-1).content, /Welcome/);
    seen = await play(place, { act: 'command', name: 'poll', options: [{ name: 'question', type: 'String', value: 'Lunch?' }, { name: 'answers', type: 'String', value: 'a, b' }] });
    assert.ok(seen.messages.some((one) => one.poll));
    assert.deepEqual(seen.notes, []);
    // Nothing of it stays in the memory of the real bot.
    assert.equal(existsSync(join(place, 'data', 'tickets.json')), false);
    await play(place, { act: 'close' });
});

test('mail: a question of the page is answered once, half a file waits', async () => {
    const { mock } = await import('node:test');
    const box = await begin({ own });
    const { openMail } = await lib(box.place, 'mail');
    const mail = openMail(box.place, box.bot);
    const ask = join(box.place, 'data', 'ask');
    const look = async () => { mock.timers.tick(1000); await pause(60); };
    mkdirSync(ask, { recursive: true });
    writeFileSync(join(ask, 'ask.json'), '{"id":"a1","do":"se');
    await look();
    assert.equal(existsSync(join(ask, 'answer.json')), false);
    writeFileSync(join(ask, 'ask.json'), JSON.stringify({ id: 'a1', do: 'send', message: 'two', room: GENERAL }));
    await look();
    const answer = JSON.parse(readFileSync(join(ask, 'answer.json'), 'utf8'));
    assert.deepEqual([answer.id, !!answer.message, existsSync(join(ask, 'ask.json'))], ['a1', true, false]);
    writeFileSync(join(ask, 'ask.json'), JSON.stringify({ id: 'a2', do: 'send', message: 'gone', room: GENERAL }));
    await look();
    assert.equal(JSON.parse(readFileSync(join(ask, 'answer.json'), 'utf8')).wrong.kind, 'gone');
    delete box.bot.post;
    writeFileSync(join(ask, 'ask.json'), JSON.stringify({ id: 'a3', do: 'send', message: 'two', room: GENERAL }));
    await look();
    assert.equal(JSON.parse(readFileSync(join(ask, 'answer.json'), 'utf8')).wrong.kind, 'gone');
    mail.close();
    await box.end();
});

test('every example runs', async () => {
    const place = folder({ modules: {} });
    const from = join(process.env.BOT_EXTENSION, 'resources', 'examples');
    for (const name of readdirSync(from)) cpSync(join(from, name), join(place, 'commands', name));
    cpSync(join(process.env.BOT_EXTENSION, 'resources', 'play', 'play.js'), join(place, 'lib', 'play.js'));
    const { play } = await import(pathToFileURL(join(place, 'lib', 'play.js')).href);
    let seen = await play(place, { act: 'open' });
    assert.deepEqual(seen.commands.map((one) => one.name).sort(), ['avatar', 'count', 'dice', 'hello', 'info', 'pick', 'suggest']);
    for (const { name } of seen.commands) {
        seen = await play(place, { act: 'command', name });
        assert.deepEqual(seen.notes, [], name);
    }
    seen = await play(place, { act: 'command', name: 'suggest' });
    seen = await play(place, { act: 'form', custom: seen.modal.custom_id, fields: { idea: 'More tea' } });
    assert.equal(seen.messages.at(-1).embeds[0].description, 'More tea');
    seen = await play(place, { act: 'command', name: 'pick' });
    seen = await play(place, { act: 'press', message: seen.messages.at(-1).id, custom: 'pick', values: ['tea'] });
    assert.match(seen.messages.at(-1).content, /takes tea/);
    await play(place, { act: 'close' });
});
