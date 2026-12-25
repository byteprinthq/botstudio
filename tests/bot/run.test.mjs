// The whole program, as a panel starts it, once in JavaScript and once in Python.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { BOT, GENERAL, LINA, SERVER, TOKEN, folder, id, member, user } from './harness.mjs';
import { program, tidy, zrzur } from './world.mjs';

afterEach(tidy);
const until = async (what) => {
    for (let at = 0; at < 100 && !what(); at++) await new Promise((done) => setTimeout(done, 50));
    assert.ok(what());
};

test('comes online with the token of the panel; it is nowhere in the output', async () => {
    const world = await zrzur();
    const place = folder({ modules: { polls: { on: true } } });
    const run = program(place, { ...world.env, ZRZUR_BOT_TOKEN: TOKEN });
    await run.says(/is online in 1 server/);
    assert.ok(!run.text.includes(TOKEN));
    await until(() => existsSync(`${place}/data/live.json`));
});
test('takes the token from .env', async () => {
    const world = await zrzur();
    const place = folder({});
    writeFileSync(`${place}/.env`, `ZRZUR_BOT_TOKEN=${TOKEN}\n`);
    const run = program(place, { ...world.env, ZRZUR_BOT_TOKEN: '' });
    await run.says(/is online in/);
});
test('no token, wrong token: said in words, ends at once', async () => {
    const world = await zrzur();
    const without = program(folder({}), world.env);
    assert.equal(await without.end, 1);
    assert.match(without.text, /There is no token yet/);
    const wrong = `${TOKEN}y`;
    const refused = program(folder({}), { ...world.env, ZRZUR_BOT_TOKEN: wrong });
    assert.equal(await refused.end, 1);
    assert.match(refused.text, /Zrzur refused the token/);
    assert.ok(!refused.text.includes(wrong));
});
test('a refused intent: starts without the part that needs it', async () => {
    const world = await zrzur({ refuse: 'Disallowed intents: SERVER_MEMBERS (switched on: )' });
    const place = folder({ modules: { welcome: { on: true }, polls: { on: true } } });
    const run = program(place, { ...world.env, ZRZUR_BOT_TOKEN: TOKEN });
    await run.says(/is online in/);
    assert.match(run.text, /Zrzur refused: GuildMembers/);
    await until(() => existsSync(`${place}/data/live.json`));
    assert.deepEqual(JSON.parse(readFileSync(`${place}/data/live.json`, 'utf8')).asleep.map((one) => one.id), ['welcome']);
});
test('Zrzur away: waits, then comes online', async () => {
    let away = true;
    const world = await zrzur({ broken: () => away });
    const run = program(folder({}), { ...world.env, ZRZUR_BOT_TOKEN: TOKEN });
    await run.says(/Trying again in 5 seconds/);
    away = false;
    await run.says(/is online in/);
});

// Python
const python = process.env.BOT_PYTHON;
const snake = (place, env) => program(place, { PYTHONIOENCODING: 'utf8', ...env }, [python, 'bot.py']);
const pyFolder = (settings) => folder(settings, process.env.BOT_BASE_PY);
const uses = (name, options) => ({
    type: 'InteractionCreate',
    interaction: { _id: id(300), type: 'Command', token: 'TOKEN', application_id: BOT, user: user(LINA, { display_name: 'لينا' }), server_id: SERVER, channel_id: GENERAL, command: { id: id(299), name, type: 'ChatInput', options } },
});
test('Python: comes online, registers, answers commands, greets', { skip: !python }, async () => {
    const world = await zrzur({ then: [uses('hello', []), uses('choose', [{ name: 'from', type: 'String', value: 'x' }]), { type: 'Bulk', v: [{ type: 'ServerMemberJoin', id: SERVER, user: id(60), member: member(id(60)) }] }] });
    const run = snake(pyFolder({ welcome: { on: true, room: GENERAL, text: 'أهلًا {user}' } }), { ...world.env, ZRZUR_BOT_TOKEN: TOKEN });
    await run.says(/is online in 1 server with 2 commands/);
    for (let at = 0; at < 60 && world.seen.calls.filter((one) => one.method === 'POST').length < 3; at++) await new Promise((done) => setTimeout(done, 50));
    const bodies = world.seen.calls.filter((one) => one.method === 'POST').map((one) => one.body);
    assert.ok(bodies.some((one) => one.data?.content === 'Hello, لينا!'), run.text + JSON.stringify(bodies));
    assert.ok(bodies.some((one) => one.data?.ephemeral === true));
    assert.ok(bodies.some((one) => one.content === `أهلًا <@${id(60)}>`), JSON.stringify(bodies));
    assert.equal(JSON.parse(world.seen.said[0]).intents, 1 + 2 + 32 + 2048);
    assert.ok(!run.text.includes(TOKEN));
});
test('Python: no token, wrong token, refused intent', { skip: !python }, async () => {
    const world = await zrzur({ refuse: 'Disallowed intents: SERVER_MEMBERS (switched on: )' });
    const without = snake(pyFolder({}), world.env);
    assert.equal(await without.end, 1);
    assert.match(without.text, /There is no token yet/);
    const wrong = snake(pyFolder({}), { ...world.env, ZRZUR_BOT_TOKEN: `${TOKEN}y` });
    assert.equal(await wrong.end, 1);
    assert.match(wrong.text, /refused the token/);
    const refused = snake(pyFolder({ welcome: { on: true } }), { ...world.env, ZRZUR_BOT_TOKEN: TOKEN });
    await refused.says(/refused the intent for members[^]*is online in/);
});
