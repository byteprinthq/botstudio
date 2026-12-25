// Giveaways: one button to take part, winners drawn by chance, also when the bot was off at the end.
import { randomInt } from 'node:crypto';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, Events, MessageFlags, PermissionFlagsBits as Can } from '@zrzur/sdk/bot';
import { memberOf } from '../lib/people.js';
import { cut, plain, seconds } from '../lib/text.js';

const LONGEST = 60 * 86_400;
const MOST_ENTRIES = 20_000;
const KEPT = 30 * 86_400_000;

/** Some of these, each with the same chance, none twice. */
export function draw(entries, count) {
    const left = [...entries];
    const drawn = [];
    while (left.length && drawn.length < count) drawn.push(left.splice(randomInt(left.length), 1)[0]);
    return drawn;
}

export default {
    defaults: { role: '' },
    needs: () => ({ rights: ['ViewChannel', 'ReadMessageHistory', 'SendMessages', 'EmbedLinks'] }),
    commands: (options, { describe }) => {
        const message = { type: 'String', name: 'message', min_length: 26, max_length: 26, ...describe('option.giveaway') };
        return [
            {
                name: 'giveaway',
                default_member_permissions: Can.ManageMessages,
                ...describe('command.giveaway'),
                options: [
                    {
                        type: 'SubCommand',
                        name: 'start',
                        ...describe('command.giveaway.start'),
                        options: [
                            { type: 'String', name: 'prize', required: true, max_length: 200, ...describe('option.prize') },
                            { type: 'String', name: 'time', required: true, max_length: 20, ...describe('option.time') },
                            { type: 'Integer', name: 'winners', min_value: 1, max_value: 20, ...describe('option.winners') },
                        ],
                    },
                    { type: 'SubCommand', name: 'end', ...describe('command.giveaway.end'), options: [message] },
                    { type: 'SubCommand', name: 'again', ...describe('command.giveaway.again'), options: [message] },
                ],
            },
        ];
    },
    start(bot, options) {
        const { t } = bot;
        const store = bot.store('giveaways');
        const all = store.data;
        const changed = new Set();
        const ending = new Set();

        const look = (one) => {
            const time = Math.floor(one.end / 1000);
            const lines = one.over
                ? [t('give.over', { time: `<t:${time}:R>` }), one.winners.length ? t('give.winners', { users: one.winners.map((id) => `<@${id}>`).join(', ') }) : t('give.nobody')]
                : [t('give.ends', { time: `<t:${time}:R>` }), t('give.count_winners', { count: one.count })];
            if (options.role && !one.over) lines.push(t('give.needs_role', { role: `<%${options.role}>` }));
            const button = new ButtonBuilder().setCustomId('give:join').setLabel(t('give.join', { count: one.entries.length })).setStyle(ButtonStyle.Primary).setDisabled(one.over);
            return { embeds: [new EmbedBuilder().setTitle(cut(one.prize, 200)).setDescription(lines.join('\n'))], components: [new ActionRowBuilder().addComponents(button)] };
        };

        const show = async (id) => {
            const room = bot.room(all[id]?.room);
            try {
                await room?.messages.edit(id, look(all[id]));
            } catch (error) {
                // The message is gone. Who won is said all the same.
                if (error?.status !== 404) bot.trouble(error);
            }
        };

        /** The one that is meant: named by its message, or the newest of this room. */
        const meant = (i, over) => {
            const id = i.options.getString('message')?.toUpperCase();
            if (id) return all[id]?.server === i.guild.id && all[id].over === over ? id : undefined;
            return Object.keys(all).filter((key) => all[key].room === i.channelId && all[key].over === over).sort().at(-1);
        };

        /** Draws among those who are still on the server. */
        async function winners(one) {
            const guild = bot.client.guilds.cache.get(one.server);
            const found = [];
            let left = one.entries;
            // Whoever left the server is passed over; after 100 the draw stops looking.
            for (let tries = 0; left.length && found.length < one.count && tries < 100; tries++) {
                const [id] = draw(left, 1);
                left = left.filter((other) => other !== id);
                if (!guild || (await memberOf(guild, id))) found.push(id);
            }
            return found;
        }

        async function end(id) {
            const one = all[id];
            if (!one || one.over || ending.has(id)) return;
            ending.add(id);
            try {
                one.winners = await winners(one);
                one.over = true;
                one.end = Math.min(one.end, bot.now());
                store.save();
                await show(id);
                await say(id);
            } finally {
                ending.delete(id);
            }
        }

        const say = async (id) => {
            const one = all[id];
            const users = one.winners.map((user) => `<@${user}>`).join(', ');
            await bot.room(one.room)?.send(one.winners.length ? t('give.won', { users, prize: plain(one.prize) }) : t('give.won_nobody', { prize: plain(one.prize) }));
        };

        bot.command('giveaway', async (i) => {
            await i.deferReply({ flags: MessageFlags.Ephemeral });
            const what = i.options.getSubcommand();
            if (what === 'start') {
                const time = seconds(i.options.getString('time', true));
                if (!time || time < 10 || time > LONGEST) return i.editReply(t('time.wrong'));
                const one = { server: i.guild.id, room: i.channelId, by: i.user.id, prize: i.options.getString('prize', true), count: i.options.getInteger('winners') ?? 1, end: bot.now() + time * 1000, entries: [], winners: [], over: false };
                const message = await i.channel.send(look(one));
                all[message.id] = one;
                store.save();
                return i.editReply(t('give.started'));
            }
            const id = meant(i, what === 'again');
            if (!id) return i.editReply(t('give.none'));
            if (what === 'end') await end(id);
            else {
                all[id].winners = await winners(all[id]);
                store.save();
                await show(id);
                await say(id);
            }
            await i.editReply(t('give.done'));
        });

        bot.press('give:join', async (i) => {
            const one = all[i.messageId];
            if (!one || one.over || bot.now() >= one.end) return bot.whisper(i, t('give.closed'));
            const at = one.entries.indexOf(i.user.id);
            if (at < 0) {
                if (options.role && !i.member.roles.cache.has(options.role)) return bot.whisper(i, t('give.needs_role', { role: `<%${options.role}>` }));
                if (one.entries.length >= MOST_ENTRIES) return bot.whisper(i, t('give.closed'));
                one.entries.push(i.user.id);
            } else one.entries.splice(at, 1);
            store.save();
            changed.add(i.messageId);
            await bot.whisper(i, t(at < 0 ? 'give.in' : 'give.out'));
        });

        // The number on the button follows every five seconds, however many people press it.
        bot.every(5, async () => {
            for (const id of [...changed]) {
                changed.delete(id);
                if (all[id] && !all[id].over) await show(id);
            }
            for (const id of Object.keys(all)) {
                if (!all[id].over && all[id].end <= bot.now()) await end(id);
                else if (all[id].over && all[id].end < bot.now() - KEPT) {
                    delete all[id];
                    store.save();
                }
            }
        });
        bot.on(Events.MessageDelete, (message) => {
            if (all[message.id]) {
                delete all[message.id];
                store.save();
            }
        });
    },
};
