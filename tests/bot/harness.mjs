// A bot folder of its own for every test, the real base in it, and the library's pretended Zrzur around it.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mock } from 'node:test';
import { pathToFileURL } from 'node:url';
import { BOT, DM, FakeSocket, GENERAL, MEMBER_ROLE, MOD_ROLE, OWNER, SAMI, SERVER, fakeApi, id, member, readyPacket, user } from './fake-zrzur.mjs';

export * from './fake-zrzur.mjs';
export const NEWS = id(50);
export const LOW_ROLE = id(22);
export const LINA = id(4);
export const TOKEN = `zrzur_bot_${BOT}.${'x'.repeat(48)}`;
export const pause = (ms = 15) => new Promise((done) => setTimeout(done, ms));
const bits = (...all) => Number(all.reduce((sum, bit) => sum | (1n << BigInt(bit)), 0n));

mock.timers.enable({ apis: ['setInterval'] });
const made = [];
process.on('exit', () => made.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

export function folder(settings, base = process.env.BOT_BASE) {
    const place = mkdtempSync(join(process.env.BOT_TESTS, 'bot-'));
    made.push(place);
    cpSync(base, place, { recursive: true });
    writeFileSync(join(place, 'package.json'), '{"type":"module"}');
    if (settings !== undefined) writeFileSync(join(place, 'settings.json'), typeof settings === 'string' ? settings : JSON.stringify(settings));
    return place;
}
export const lib = (place, name) => import(pathToFileURL(join(place, 'lib', `${name}.js`)).href);

/** The server of the library, and: a room for news, a role below the bot, Lina who may do nothing, and a bot that may do a lot. */
export function ready() {
    const packet = readyPacket();
    const [server] = packet.servers;
    server.roles[MOD_ROLE].permissions.a = bits(0, 2, 6, 7, 8, 9, 20, 21, 22, 23, 26, 27, 50);
    server.roles[LOW_ROLE] = { name: 'Chess', permissions: { a: 0, d: 0 }, rank: 6 };
    server.channels.push(NEWS);
    packet.channels.push({ channel_type: 'TextChannel', _id: NEWS, server: SERVER, name: 'news' });
    packet.users.push(user(LINA, { display_name: 'Lina' }));
    packet.members.push(member(LINA));
    return packet;
}

/** What Zrzur answers when nothing else is said. Everything sent into rooms is kept in `sent`. */
function answers() {
    let next = 700;
    const sent = [];
    const message = ({ path, body }) => {
        const one = { _id: id(next++), channel: path.split('/')[2], author: BOT, ...body, content: body.content ?? '' };
        sent.push(one);
        return one;
    };
    return {
        sent,
        routes: {
            'GET /users/@me': user(BOT, { bot: { owner: OWNER } }),
            'POST /channels/{target}/messages': message,
            'GET /channels/{target}/messages/{msg}': ({ path }) => sent.find((one) => one._id === path.split('/').at(-1)) ?? Response.json({ type: 'NotFound' }, { status: 404 }),
            'PATCH /channels/{target}/messages/{msg}': ({ path, body }) => ({ _id: path.split('/').at(-1), channel: path.split('/')[2], author: BOT, content: '', ...body }),
            'POST /servers/{server}/channels': ({ body }) => ({ channel_type: 'TextChannel', _id: id(next++), server: SERVER, name: body.name }),
        },
    };
}

export async function begin(modules = {}, { settings = {}, routes = {}, packet = ready(), at = Date.now(), place, without, start = true } = {}) {
    const clock = { at };
    const given = answers();
    const people = new Map(packet.members.map((one) => [one._id.user, one]));
    const api = fakeApi({ ...given.routes, 'GET /servers/{server_id}/members/{member_id}': ({ path }) => people.get(path.split('/').at(-1)) ?? Response.json({ type: 'NotFound' }, { status: 404 }),
        'PATCH /servers/{server_id}/members/{member_id}': ({ path, body }) => {
            const one = { ...(people.get(path.split('/').at(-1)) ?? member(path.split('/').at(-1))), ...body };
            people.set(one._id.user, one);
            return one;
        },
        ...routes });
    place ??= folder({ ...settings, modules: Object.fromEntries(Object.entries(modules).map(([name, options]) => [name, { on: true, ...options }])) });
    const { createBot } = await lib(place, 'bot');
    const bot = await createBot({ folder: place, token: TOKEN, without, now: () => clock.at, client: { fetch: api, WebSocket: FakeSocket, apiUrl: 'http://api.test', wsUrl: 'ws://gateway.test', cdnUrl: 'http://cdn.test' } });
    const said = [];
    const real = console.error;
    console.error = (...all) => {
        said.push(all.join(' '));
        if (process.env.BOT_SAY) console.log('   bot:', ...all);
    };
    const box = {
        bot, api, clock, place, said, people,
        sent: given.sent,
        push: async (one) => {
            FakeSocketOf(bot).push(one);
            await pause();
        },
        later: async (seconds) => {
            clock.at += seconds * 1000;
            mock.timers.tick(seconds * 1000);
            await pause(25);
        },
        read: (name) => JSON.parse(readFileSync(join(place, 'data', `${name}.json`), 'utf8')),
        end: async () => {
            await bot.stop();
            console.error = real;
        },
    };
    let socket;
    const FakeSocketOf = () => socket;
    if (!start) return box;
    const started = bot.start();
    started.catch(() => {});
    await pause();
    socket = FakeSocket.last;
    socket.push({ type: 'Authenticated' });
    socket.push(packet);
    await started;
    await pause();

    let number = 300;
    /** Somebody does something; what comes back is what they see, in order. */
    const interact = async (who, extra, { can = [22, 20], room = GENERAL, server = SERVER } = {}) => {
        const _id = id(number++);
        const from = api.calls.length;
        await box.push({
            type: 'InteractionCreate',
            interaction: {
                _id, version: 1, application_id: BOT, type: 'Command', token: 'TOKEN',
                user: packet.users.find((one) => one._id === who) ?? user(who),
                ...(server ? { member: people.get(who) ?? member(who), server_id: server } : {}),
                channel_id: room,
                user_permissions: bits(...can),
                app_permissions: bits(22, 26),
                respond_by: new Date(Date.now() + 3000).toISOString(),
                expires_at: new Date(Date.now() + 900_000).toISOString(),
                ...extra,
            },
        });
        await pause();
        return api.calls.slice(from).filter((call) => call.path.startsWith('/interactions/') || /\/webhooks?\//.test(call.path)).map((call) => call.body);
    };
    const resolved = (options) => {
        const ids = options.flatMap((one) => [one, ...(one.options ?? [])]).filter((one) => one.type === 'User').map((one) => one.value);
        return { users: Object.fromEntries(ids.map((one) => [one, packet.users.find((other) => other._id === one) ?? user(one)])), members: Object.fromEntries(ids.filter((one) => people.has(one)).map((one) => [one, people.get(one)])) };
    };
    const kind = (value) => (typeof value === 'number' ? 'Integer' : typeof value === 'boolean' ? 'Boolean' : /^01KG0{16}/.test(value) && value.length === 26 ? 'User' : 'String');
    box.command = (who, name, values = {}, about) => {
        const [first, sub] = name.split(' ');
        let options = Object.entries(values).map(([key, value]) => ({ name: key, type: value?.type ?? kind(value), value: value?.type ? value.value : value }));
        if (sub) options = [{ name: sub, type: 'SubCommand', options }];
        return interact(who, { command: { id: id(299), name: first, type: 'ChatInput', version: '1', options, resolved: resolved(options) } }, about);
    };
    box.press = (who, custom, message, about) => interact(who, { type: 'Component', message_id: message ?? id(698), component: { custom_id: custom, component_type: 'Button' } }, about);
    box.choose = (who, custom, values, message) => interact(who, { type: 'Component', message_id: message ?? id(698), component: { custom_id: custom, component_type: 'StringSelect', values } });
    box.form = (who, custom, fields, about) => interact(who, { type: 'ModalSubmit', modal: { custom_id: custom, fields: Object.entries(fields).map(([key, value]) => ({ custom_id: key, value })) } }, about);
    box.suggest = (who, name, option, value) => interact(who, { type: 'Autocomplete', command: { id: id(299), name, type: 'ChatInput', version: '1', options: [{ name: option, type: 'String', value }], focused: option } });
    box.write = (who, content, extra = {}) => box.push({ type: 'Message', _id: id(number++), channel: GENERAL, author: who, content, ...extra });
    return box;
}
/** The words of the last answer. */
export const last = (seen) => {
    const body = seen.at(-1);
    return body?.data?.content ?? body?.content ?? JSON.stringify(body);
};
export { bits, DM };
