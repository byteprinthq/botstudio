// The play area of the page "Bot": the real modules and commands of this bot, on a server that exists only here.
// Nothing in this file reaches Zrzur. Bot Studio puts it here when the play area is opened; it may be deleted at any time.
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createBot } from './bot.js';
import { hide } from './trouble.js';

const API = 'http://play.invalid';
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const MOST = { messages: 100, notes: 20 };
let last = 0;
/** Ids like those of Zrzur: they begin with the time, so newer ones are larger. */
const id = () => {
    last = Math.max(last + 1, Date.now());
    let time = '';
    for (let rest = last, at = 0; at < 10; at++, rest = Math.floor(rest / 32)) time = LETTERS[rest % 32] + time;
    return time + Array.from({ length: 16 }, () => LETTERS[Math.floor(Math.random() * 32)]).join('');
};
const bits = (...all) => Number(all.reduce((sum, bit) => sum | (1n << BigInt(bit)), 0n));
const ALL = bits(0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 20, 21, 22, 23, 24, 25, 26, 27, 29, 38, 50);
const MEMBER = bits(20, 21, 22, 26, 27, 29);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** The rooms and roles the settings speak of have to exist, under the names the bot knows them by. */
async function places(folder, settings) {
    const live = await readFile(join(folder, 'data', 'live.json'), 'utf8').then(JSON.parse).catch(() => ({}));
    const known = live.servers?.[0];
    const rooms = new Map((known?.rooms ?? []).slice(0, 50).map((one) => [one.id, one.name]));
    const roles = new Map((known?.roles ?? []).slice(0, 50).map((one) => [one.id, one.name]));
    const groups = new Map((known?.groups ?? []).map((one) => [one.id, one.name]));
    const walk = (one, key) => {
        if (Array.isArray(one)) return one.forEach((part) => walk(part, key));
        if (one && typeof one === 'object') return Object.entries(one).forEach(([name, part]) => walk(part, name));
        if (typeof one !== 'string' || !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(one)) return undefined;
        const [into, word] = key === 'role' || key === 'team' ? [roles, 'role'] : key === 'group' ? [groups, 'group'] : [rooms, 'room'];
        if (!into.has(one)) into.set(one, `${word}-${into.size + 1}`);
        return undefined;
    };
    walk(settings.modules, '');
    if (!rooms.size) rooms.set(id(), 'general');
    return { name: known?.name ?? 'My server', rooms, roles, groups };
}

let now = null;

class Line {
    static last;
    #on = {};
    constructor() {
        Line.last = this;
        queueMicrotask(() => this.#tell('open', {}));
    }
    addEventListener(type, handler) {
        (this.#on[type] ??= []).push(handler);
    }
    removeEventListener() {}
    #tell(type, event) {
        for (const handler of this.#on[type] ?? []) handler(event);
    }
    push(packet) {
        this.#tell('message', { data: JSON.stringify(packet) });
    }
    send() {}
    close() {}
}

async function open(folder) {
    await close();
    const memory = join(folder, 'data', 'play');
    // Every time from the beginning: what happened here is worth nothing.
    await rm(memory, { recursive: true, force: true });
    await mkdir(memory, { recursive: true });
    const settings = await readFile(join(folder, 'settings.json'), 'utf8').then(JSON.parse).catch(() => ({ modules: {} }));
    const place = await places(folder, { modules: settings.modules ?? {} });
    const [BOT, YOU, LINA, SERVER, TOP] = [id(), id(), id(), id(), id()];
    const user = (_id, username, more = {}) => ({ _id, username, discriminator: '0001', relationship: 'None', online: true, ...more });
    const member = (_id, roles = []) => ({ _id: { server: SERVER, user: _id }, joined_at: new Date().toISOString(), roles });
    const users = new Map([user(BOT, 'bot', { bot: { owner: YOU } }), user(YOU, 'you', { display_name: 'You' }), user(LINA, 'lina', { display_name: 'Lina' })].map((one) => [one._id, one]));
    const members = new Map([member(BOT, [TOP]), member(YOU), member(LINA)].map((one) => [one._id.user, one]));
    const channels = new Map([...place.rooms].map(([_id, name]) => [_id, { channel_type: 'TextChannel', _id, server: SERVER, name }]));
    const server = {
        _id: SERVER, owner: YOU, name: place.name, channels: [...channels.keys()],
        categories: [...place.groups].map(([one, title]) => ({ id: one, title, channels: [] })),
        roles: { [TOP]: { name: 'Bot', permissions: { a: ALL, d: 0 }, rank: 0 }, ...Object.fromEntries([...place.roles].map(([one, name], at) => [one, { name, permissions: { a: 0, d: 0 }, rank: at + 1 }])) },
        default_permissions: MEMBER, system_messages: {}, approximate_member_count: 3,
    };
    const play = { folder, messages: [], notes: [], modal: null, choices: null, asked: null, socket: null, bot: null, ids: { BOT, YOU, LINA, SERVER }, users, members, channels, room: channels.keys().next().value };

    const say = (one) => {
        play.messages.push(one);
        if (play.messages.length > MOST.messages) play.messages.shift();
        return one;
    };
    const change = (one, body) => {
        if (!one) return;
        for (const key of ['content', 'embeds', 'components']) if (body[key] !== undefined && body[key] !== null) one[key] = body[key];
        one.waiting = false;
        one.changed = true;
    };
    const no = (type, status, more = {}) => Response.json({ type, ...more }, { status });
    const answer = (method, path, body) => {
        const [, first, second, third, fourth, fifth] = path.split('/');
        if (path === '/') return { features: { autumn: { url: `${API}/files` } } };
        if (path === '/users/@me') return users.get(BOT);
        if (first === 'users') return third === 'dm' ? { channel_type: 'DirectMessage', _id: `${second.slice(0, 25)}D`, active: true, recipients: [BOT, second] } : (users.get(second) ?? no('NotFound', 404));
        if (first === 'files') return { id: id() };
        if (first === 'applications') return body ? (Array.isArray(body) ? body.map((one) => ({ ...one, _id: id(), application_id: BOT, version: '1', type: one.type ?? 'ChatInput' })) : body) : [];
        if (first === 'interactions') {
            const of = play.messages.filter((one) => one.answer === second);
            if (fourth === 'callback') {
                const data = body.data ?? {};
                if (body.type === 'Modal') play.modal = body.modal;
                else if (body.type === 'AutocompleteResult') play.choices = body.choices ?? [];
                else if (body.type === 'UpdateMessage') change(play.messages.find((one) => one._id === play.asked?.message), data);
                else if (body.type !== 'DeferredUpdate') say({ _id: id(), answer: second, channel: play.asked.room, author: BOT, private: data.ephemeral === true, waiting: body.type === 'DeferredMessage', content: '', ...data });
                return undefined;
            }
            if (fourth === 'followups') return say({ _id: id(), channel: play.asked.room, author: BOT, private: body.ephemeral === true, content: '', ...body });
            const one = fourth === 'original' ? of[0] : play.messages.find((message) => message._id === fifth);
            if (method === 'DELETE') play.messages = play.messages.filter((message) => message !== one);
            else change(one ?? play.messages.find((message) => message._id === play.asked?.message), body);
            return undefined;
        }
        if (first === 'channels' && third === 'messages') {
            if (fourth === 'bulk') {
                play.messages = play.messages.filter((one) => !body.ids.includes(one._id));
                return undefined;
            }
            if (method === 'POST' && !fourth) return say({ _id: id(), channel: second, author: BOT, ...body, content: body.content ?? '' });
            const one = play.messages.find((message) => message._id === fourth);
            if (!fourth) return play.messages.filter((message) => message.channel === second && !message.private).reverse();
            if (!one) return no('NotFound', 404);
            if (method === 'PATCH') change(one, body);
            if (method === 'DELETE') play.messages = play.messages.filter((message) => message !== one);
            return method === 'DELETE' ? undefined : one;
        }
        if (first === 'channels' && method === 'DELETE' && !third) {
            channels.delete(second);
            play.messages = play.messages.filter((one) => one.channel !== second);
            play.socket.push({ type: 'ChannelDelete', id: second });
            return undefined;
        }
        if (first === 'channels') return channels.get(second);
        if (first === 'servers' && third === 'channels' && method === 'POST') {
            const one = { channel_type: 'TextChannel', _id: id(), server: SERVER, name: body.name };
            channels.set(one._id, one);
            play.socket.push({ type: 'ChannelCreate', ...one });
            return one;
        }
        if (first === 'servers' && third === 'members' && fourth) {
            const one = members.get(fourth);
            if (!one) return no('NotFound', 404);
            if (method === 'DELETE') {
                members.delete(fourth);
                return undefined;
            }
            if (method === 'PATCH') {
                Object.assign(one, body, { remove: undefined });
                play.socket.push({ type: 'ServerMemberUpdate', id: one._id, data: body, clear: body.remove ?? [] });
            }
            return one;
        }
        if (first === 'servers' && third === 'members') return { members: [...members.values()], users: [...users.values()] };
        if (first === 'servers' && !third) return server;
        return undefined;
    };
    const fetchHere = async (url, init = {}) => {
        const at = new URL(String(url));
        // Modules that ask others, a feed or a game server, really do so.
        if (at.origin !== API) return fetch(url, init);
        const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
        const found = answer((init.method ?? 'GET').toUpperCase(), at.pathname, body);
        return found instanceof Response ? found : found === undefined ? new Response(null, { status: 204 }) : Response.json(found);
    };
    const bot = await createBot({ folder, memory, token: `zrzur_bot_${BOT}.${'x'.repeat(48)}`, client: { fetch: fetchHere, WebSocket: Line, apiUrl: API, wsUrl: 'ws://play.invalid', cdnUrl: `${API}/files` } });
    const trouble = bot.trouble;
    bot.trouble = (error, interaction) => {
        play.notes.push(hide(error?.message ?? error).slice(0, 300));
        play.notes = play.notes.slice(-MOST.notes);
        trouble(error, interaction);
    };
    play.bot = bot;
    const started = bot.start();
    started.catch(() => {});
    await wait(20);
    play.socket = Line.last;
    play.socket.push({ type: 'Authenticated' });
    play.socket.push({ type: 'Ready', users: [...users.values()], servers: [server], channels: [...channels.values()], members: [...members.values()], emojis: [], voice_states: [] });
    await Promise.race([started, wait(5000).then(() => Promise.reject(new Error('The play area did not start.')))]);
    play.commands = JSON.parse(await readFile(join(memory, 'data', 'commands.json'), 'utf8')).commands;
    now = play;
}

async function close() {
    const before = now;
    now = null;
    await before?.bot.stop();
}

/** Zrzur sends the names of whoever and whatever was chosen along. */
function resolved(options) {
    const found = { users: {}, members: {}, roles: {}, channels: {} };
    for (const one of options.flatMap((option) => [option, ...(option.options ?? []), ...(option.options ?? []).flatMap((inner) => inner.options ?? [])])) {
        if (one.type === 'User' && now.users.has(one.value)) {
            found.users[one.value] = now.users.get(one.value);
            if (now.members.has(one.value)) found.members[one.value] = now.members.get(one.value);
        }
        if (one.type === 'Channel' && now.channels.has(one.value)) found.channels[one.value] = now.channels.get(one.value);
    }
    return found;
}

async function interact(ask, extra) {
    const { ids } = now;
    const who = ask.as === 'member' ? ids.LINA : ids.YOU;
    now.asked = { message: ask.message, room: now.room };
    now.modal = now.choices = null;
    now.socket.push({
        type: 'InteractionCreate',
        interaction: {
            _id: id(), version: 1, application_id: ids.BOT, token: 'PLAY', user: now.users.get(who), member: now.members.get(who), server_id: ids.SERVER, channel_id: now.room,
            user_permissions: ask.as === 'member' ? MEMBER : ALL, app_permissions: ALL, respond_by: new Date(Date.now() + 3000).toISOString(), expires_at: new Date(Date.now() + 900_000).toISOString(), ...extra,
        },
    });
}

/** Waits until nothing new has come for a moment, three seconds at most. */
async function calm() {
    let before = '';
    for (let turn = 0, still = 0; turn < 30 && still < 3; turn++) {
        await wait(100);
        const seen = JSON.stringify([now.messages, now.modal, now.choices]);
        still = seen === before && !now.messages.some((one) => one.waiting) ? still + 1 : 0;
        before = seen;
    }
}

export async function play(folder, ask) {
    if (ask.act === 'close') {
        await close();
        return { closed: true };
    }
    if (ask.act === 'open' || !now) await open(folder);
    now.modal = null;
    if (ask.room && now.channels.has(ask.room)) now.room = ask.room;
    if (ask.act === 'command') {
        const json = now.commands.find((one) => one.json.name === ask.name)?.json;
        if (!json) return { ...shown(), wrong: { kind: 'gone', text: '' } };
        if (ask.as === 'member' && json.default_member_permissions && (BigInt(MEMBER) & BigInt(json.default_member_permissions)) !== BigInt(json.default_member_permissions)) {
            return { ...shown(), refused: true };
        }
        const options = Array.isArray(ask.options) ? ask.options : [];
        await interact(ask, { type: 'Command', command: { id: id(), name: ask.name, type: 'ChatInput', version: '1', options, resolved: resolved(options) } });
    } else if (ask.act === 'press') {
        await interact(ask, { type: 'Component', message_id: ask.message, component: { custom_id: ask.custom, component_type: ask.values ? 'StringSelect' : 'Button', ...(ask.values ? { values: ask.values } : {}) } });
    } else if (ask.act === 'form') {
        await interact(ask, { type: 'ModalSubmit', modal: { custom_id: ask.custom, fields: Object.entries(ask.fields ?? {}).map(([custom_id, value]) => ({ custom_id, value: String(value ?? '') })) } });
    } else if (ask.act === 'write') {
        const one = { _id: id(), channel: now.room, author: ask.as === 'member' ? now.ids.LINA : now.ids.YOU, content: String(ask.content).slice(0, 2000) };
        now.messages.push(one);
        now.socket.push({ type: 'Message', ...one });
    } else if (ask.act === 'join') {
        const who = { _id: id(), username: 'newcomer', display_name: 'Newcomer', discriminator: '0001', relationship: 'None', online: true };
        const member = { _id: { server: now.ids.SERVER, user: who._id }, joined_at: new Date().toISOString(), roles: [] };
        now.users.set(who._id, who);
        now.members.set(who._id, member);
        now.socket.push({ type: 'ServerMemberJoin', id: now.ids.SERVER, user: who._id, member });
    }
    await calm();
    return shown();
}

/** What the page draws. */
const shown = () => ({
    room: now.room,
    rooms: [...now.channels.values()].map((one) => ({ id: one._id, name: one.name })),
    people: [...now.users.values()].map((one) => ({ id: one._id, name: one.display_name ?? one.username, bot: !!one.bot })),
    roles: Object.entries(now.bot.client.guilds.cache.first()?.raw.roles ?? {}).map(([one, role]) => ({ id: one, name: role.name })),
    messages: now.messages.map(({ _id, channel, author, content, embeds, components, poll, private: alone, waiting, changed, attachments }) => ({ id: _id, channel, author, content, embeds, components, poll, private: alone === true, waiting: waiting === true, changed: changed === true, files: attachments?.length ?? 0 })),
    modal: now.modal,
    commands: now.commands.map((one) => ({ from: one.from, ...one.json })),
    asleep: now.bot.asleep,
    notes: now.notes,
});
