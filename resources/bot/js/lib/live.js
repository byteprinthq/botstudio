// How the bot is doing. Every ten seconds this is written into data/live.json, where the page "Bot" reads it.
// It holds names of servers, rooms and roles, and numbers; never what people write, and never the token.
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PermissionFlagsBits } from '@zrzur/sdk/bot';

const MOST = { servers: 100, detailed: 10, rooms: 300, roles: 200, errors: 25, minutes: 60 };

export function createLive({ folder, now }) {
    const minutes = new Map();
    const errors = [];
    const waiting = new Map();
    const numbers = { answers: 0, requests: 0, limits: 0, reconnects: 0, slowest: 0, spent: 0 };
    const began = now();
    let changed = true;
    let written = 0;
    let writing = Promise.resolve();

    const count = () => {
        const minute = Math.floor(now() / 60_000);
        minutes.set(minute, (minutes.get(minute) ?? 0) + 1);
        for (const old of minutes.keys()) if (old <= minute - MOST.minutes) minutes.delete(old);
    };

    const live = {
        touch: () => {
            changed = true;
        },
        /** The error of a moment ago is counted, not listed again. */
        wrong: (what) => {
            const last = errors.find((one) => one.type === what.type && one.file === what.file && one.line === what.line && one.text === what.text);
            if (last) {
                last.times += 1;
                last.at = now();
            } else {
                errors.unshift({ ...what, at: now(), times: 1 });
                errors.length = Math.min(errors.length, MOST.errors);
            }
            changed = true;
        },
        /** Looks at every request on its way out: how many, how often Zrzur said "slower", how long an answer took. */
        watch: (send) => async (url, init) => {
            const answer = await send(url, init);
            numbers.requests += 1;
            if (answer.status === 429) numbers.limits += 1;
            const id = String(url).match(/\/interactions\/([0-9A-Z]{26})\/[^/]+\/callback/)?.[1];
            if (id && answer.ok) {
                const took = now() - (waiting.get(id) ?? now());
                waiting.delete(id);
                numbers.answers += 1;
                numbers.spent += took;
                numbers.slowest = Math.max(numbers.slowest, took);
                count();
            }
            changed = true;
            return answer;
        },
        follow: (client) => {
            client.on('InteractionCreate', (packet) => {
                waiting.set(packet.interaction._id, now());
                // One that nobody ever answered is forgotten.
                if (waiting.size > 500) waiting.delete(waiting.keys().next().value);
            });
            client.on('shardReconnecting', () => {
                numbers.reconnects += 1;
                changed = true;
            });
        },
        errors,
        /** What the page reads. */
        read: (bot, stopped = false) => {
            const minute = Math.floor(now() / 60_000);
            const rights = [...new Set(bot.modules.flatMap((one) => one.needs.rights))];
            const guilds = [...bot.client.guilds.cache.values()];
            return {
                version: 1,
                at: now(),
                began,
                stopped,
                bot: bot.client.user ? { id: bot.client.user.id, name: bot.client.user.username } : null,
                ping: Math.max(0, Math.round(bot.client.ws.ping || 0)),
                modules: bot.modules.map((one) => one.id),
                asleep: bot.asleep,
                numbers: {
                    answers: numbers.answers,
                    requests: numbers.requests,
                    limits: numbers.limits,
                    reconnects: numbers.reconnects,
                    average: numbers.answers ? Math.round(numbers.spent / numbers.answers) : null,
                    slowest: numbers.answers ? numbers.slowest : null,
                },
                minutes: Array.from({ length: MOST.minutes }, (_, at) => minutes.get(minute - MOST.minutes + 1 + at) ?? 0),
                errors,
                count: guilds.length,
                servers: guilds.slice(0, MOST.servers).map((guild, at) => server(guild, rights, at < MOST.detailed)),
            };
        },
        save: (bot, stopped = false) => {
            // Nothing new: still a sign of life every minute.
            if (!changed && !stopped && now() - written < 60_000) return writing;
            changed = false;
            written = now();
            const text = JSON.stringify(live.read(bot, stopped));
            const file = join(folder, 'data', 'live.json');
            writing = writing
                .then(() => mkdir(join(folder, 'data'), { recursive: true }))
                .then(() => writeFile(`${file}.new`, text))
                .then(() => rename(`${file}.new`, file))
                .catch((error) => console.error(`data/live.json could not be written: ${error.message}`));
            return writing;
        },
    };
    return live;
}

/** A server as the forms of the page need it: rooms and roles to choose from, and the rights the bot lacks there. */
function server(guild, rights, detailed) {
    const me = guild.members.me;
    const one = {
        id: guild.id,
        name: guild.name,
        members: guild.memberCount,
        missing: me ? rights.filter((right) => !me.permissions.has(bitOf(right))) : [],
    };
    if (!detailed) return one;
    return {
        ...one,
        rooms: [...guild.channels.cache.values()]
            .filter((room) => room.isSendable?.() && !room.isThread?.())
            .slice(0, MOST.rooms)
            .map((room) => ({ id: room.id, name: room.name })),
        groups: [...guild.channels.cache.values()].filter((room) => room.type === 4).slice(0, 50).map((group) => ({ id: group.id, name: group.name })),
        // Only roles below the bot's own can be given by it.
        roles: [...guild.roles.cache.values()]
            .filter((role) => role.id !== guild.id)
            .slice(0, MOST.roles)
            .map((role) => ({ id: role.id, name: role.name, can: !!me && (me.id === guild.ownerId || me.roles.highest.comparePositionTo(role) > 0) })),
    };
}

/** Create Polls is newer than the names of the library: it is bit 50. */
export const bitOf = (right) => (right === 'CreatePolls' ? 1n << 50n : PermissionFlagsBits[right]);
