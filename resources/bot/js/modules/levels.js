// People who write get points, points make levels, levels can bring roles. What they write is never read or kept.
import { EmbedBuilder, Events } from '@zrzur/sdk/bot';
import { isOwner, memberOf, whyNotRole } from '../lib/people.js';
import { cut, plain, put } from '../lib/text.js';
import { known } from '../lib/trouble.js';

/** Points needed for a level: 100, 300, 600, 1000 and so on. */
export const needed = (level) => 50 * level * (level + 1);
export const levelOf = (points) => Math.floor((Math.sqrt(1 + points / 12.5) - 1) / 2);

export default {
    defaults: { least: 15, most: 25, pause: 60, say: 'here', room: '', text: '{user} is now level {level}.', quiet: [], rewards: [] },
    needs: (options) => ({ rights: ['ViewChannel', 'SendMessages', 'EmbedLinks', ...(options.rewards.length ? ['AssignRoles'] : [])] }),
    commands: (options, { describe }) => [
        { name: 'rank', ...describe('command.rank'), options: [{ type: 'User', name: 'member', ...describe('option.member') }] },
        { name: 'top', ...describe('command.top') },
    ],
    start(bot, options) {
        const { t } = bot;
        const store = bot.store('levels');
        const last = new Map();
        const quiet = new Set(options.quiet);

        bot.on(Events.MessageCreate, async (message) => {
            const { guild, author, channelId } = message;
            if (!guild || !author || author.bot || message.system || message.webhookId || quiet.has(channelId)) return;
            const key = `${guild.id}:${author.id}`;
            if (bot.now() - (last.get(key) ?? 0) < options.pause * 1000) return;
            last.set(key, bot.now());
            if (last.size > 10_000) last.delete(last.keys().next().value);
            const people = (store.data[guild.id] ??= {});
            const before = people[author.id] ?? 0;
            const low = Math.max(0, Math.min(options.least, options.most));
            people[author.id] = before + low + Math.floor(Math.random() * (Math.abs(options.most - options.least) + 1));
            store.save();
            const level = levelOf(people[author.id]);
            if (level > levelOf(before)) await up(message, level);
        });

        async function up(message, level) {
            const { guild, author } = message;
            const rewards = options.rewards.filter((one) => one.role && one.level <= level).map((one) => one.role);
            if (rewards.length && !isOwner(guild, author.id)) {
                const member = await memberOf(guild, author.id);
                for (const role of rewards) {
                    if (!member || member.roles.cache.has(role) || !guild.roles.cache.has(role)) continue;
                    const why = await whyNotRole(guild, role);
                    if (why) bot.trouble(known('rank', t(why)));
                    else await member.roles.add(role, `Level ${level}`);
                }
            }
            if (options.say === 'off') return;
            const room = options.say === 'room' ? bot.room(options.room, guild) : bot.room(message.channelId);
            await room?.send(cut(put(options.text, { user: `<@${author.id}>`, name: plain(author.displayName), level, server: plain(guild.name) }), 2000));
        }

        const order = (guild) => Object.entries(store.data[guild.id] ?? {}).sort((a, b) => b[1] - a[1]);

        bot.command('rank', async (i) => {
            const user = i.options.getUser('member') ?? i.user;
            const all = order(i.guild);
            const at = all.findIndex(([id]) => id === user.id);
            if (at < 0) return bot.whisper(i, t('level.none'));
            const points = all[at][1];
            const level = levelOf(points);
            await i.reply({
                embeds: [
                    new EmbedBuilder()
                        .setTitle(cut(user.displayName, 100))
                        .setDescription(t('level.rank', { level, place: at + 1, points: points - needed(level), next: needed(level + 1) - needed(level) })),
                ],
            });
        });
        bot.command('top', async (i) => {
            const lines = order(i.guild).slice(0, 10).map(([id, points], at) => t('level.line', { place: at + 1, user: `<@${id}>`, level: levelOf(points), points }));
            if (!lines.length) return bot.whisper(i, t('level.none'));
            await i.reply({ embeds: [new EmbedBuilder().setTitle(t('level.top')).setDescription(lines.join('\n'))] });
        });
    },
};
