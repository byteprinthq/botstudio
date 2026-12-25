// Warnings, mute, kick, ban, clearing messages, and a log of all of it.
import { EmbedBuilder, MessageFlags, PermissionFlagsBits as Can } from '@zrzur/sdk/bot';
import { memberOf, whyNot } from '../lib/people.js';
import { cut, plain } from '../lib/text.js';

const MOST_WARNINGS = 50;

export default {
    defaults: { log: '', mute_after: 3, mute_minutes: 60 },
    needs: (options) => ({
        rights: ['ViewChannel', 'ReadMessageHistory', 'ModerateMembers', 'KickMembers', 'BanMembers', 'ManageMessages', ...(options.log ? ['SendMessages', 'EmbedLinks'] : [])],
    }),
    commands(options, { describe }) {
        const who = { type: 'User', name: 'member', required: true, ...describe('option.member') };
        const reason = { type: 'String', name: 'reason', max_length: 300, ...describe('option.reason') };
        const command = (name, right, ...all) => ({ name, default_member_permissions: Can[right], options: all, ...describe(`command.${name}`) });
        return [
            command('warn', 'ModerateMembers', who, reason),
            command('warnings', 'ModerateMembers', who),
            command('unwarn', 'ModerateMembers', who, { type: 'Integer', name: 'number', min_value: 1, max_value: MOST_WARNINGS, ...describe('option.warning_number') }),
            command('mute', 'ModerateMembers', who, { type: 'Integer', name: 'minutes', required: true, min_value: 1, max_value: 40_320, ...describe('option.minutes') }, reason),
            command('unmute', 'ModerateMembers', who),
            command('kick', 'KickMembers', who, reason),
            command('ban', 'BanMembers', who, reason, { type: 'Integer', name: 'delete_days', min_value: 0, max_value: 7, ...describe('option.delete_days') }),
            command('unban', 'BanMembers', { type: 'String', name: 'id', required: true, min_length: 26, max_length: 26, ...describe('option.user_id') }),
            command('clear', 'ManageMessages', { type: 'Integer', name: 'count', required: true, min_value: 1, max_value: 100, ...describe('option.count') }),
        ];
    },
    start(bot, options) {
        const { t } = bot;
        const warnings = bot.store('warnings');
        const of = (guild, id) => ((warnings.data[guild.id] ??= {})[id] ??= []);
        const because = (i) => cut(i.options.getString('reason') ?? '', 300);
        /** What Zrzur writes into the audit log: the reason, and who asked the bot for it. */
        const audit = (i) => cut(`${because(i)} (${i.user.username}, /${i.commandName})`.trim(), 500);

        const log = async (i, id, what, extra = '') => {
            const room = bot.room(options.log, i.guild);
            if (!room) return;
            const lines = [`${t('log.member')}: <@${id}>`, `${t('log.by')}: <@${i.user.id}>`];
            if (because(i)) lines.push(`${t('log.reason')}: ${plain(because(i))}`);
            if (extra) lines.push(extra);
            try {
                await room.send({ embeds: [new EmbedBuilder().setTitle(t(`log.${what}`)).setDescription(lines.join('\n')).setTimestamp()], flags: MessageFlags.SuppressNotifications });
            } catch (error) {
                // What was asked for is done; only the log is missing it.
                bot.trouble(error);
            }
        };

        /** The same way for every command: find the member, look at the order of the roles, do it, say so. */
        const act = (name, { away = false } = {}, work) =>
            bot.command(name, async (i) => {
                await i.deferReply({ flags: MessageFlags.Ephemeral });
                const user = i.options.getUser('member', true);
                const member = await memberOf(i.guild, user.id);
                if (!member && !away) return i.editReply(t('not.here'));
                const why = member ? await whyNot(i, member) : null;
                if (why) return i.editReply(t(why));
                await i.editReply(await work(i, member, user));
            });

        act('warn', {}, async (i, member) => {
            const list = of(i.guild, member.id);
            list.push({ reason: because(i), by: i.user.id, at: bot.now() });
            if (list.length > MOST_WARNINGS) list.shift();
            warnings.save();
            const mute = options.mute_after > 0 && options.mute_minutes > 0 && list.length % options.mute_after === 0;
            if (mute) await member.timeout(Math.min(options.mute_minutes, 40_320) * 60_000, audit(i));
            const number = t('warn.number', { number: list.length });
            await log(i, member.id, 'warn', mute ? `${number}\n${t('warn.muted', { minutes: options.mute_minutes })}` : number);
            return t(mute ? 'warn.done_muted' : 'warn.done', { user: `<@${member.id}>`, number: list.length, minutes: options.mute_minutes });
        });

        bot.command('warnings', async (i) => {
            const user = i.options.getUser('member', true);
            const list = warnings.data[i.guild.id]?.[user.id] ?? [];
            const lines = list.map((one, at) => `${at + 1}. <t:${Math.floor(one.at / 1000)}:d> <@${one.by}>${one.reason ? `: ${plain(one.reason)}` : ''}`);
            // The newest are what somebody wants to see; the rest is counted.
            while (lines.join('\n').length > 1800) lines.shift();
            await i.reply({ content: list.length ? `${t('warnings.of', { user: `<@${user.id}>`, count: list.length })}\n${lines.join('\n')}` : t('warnings.none'), flags: MessageFlags.Ephemeral });
        });

        act('unwarn', { away: true }, async (i, member, user) => {
            const list = warnings.data[i.guild.id]?.[user.id] ?? [];
            const number = i.options.getInteger('number');
            if (!list.length) return t('warnings.none');
            if (number && number > list.length) return t('warnings.no_such');
            if (number) list.splice(number - 1, 1);
            if (!number || !list.length) delete warnings.data[i.guild.id][user.id];
            warnings.save();
            await log(i, user.id, 'unwarn');
            return t('unwarn.done');
        });

        act('mute', {}, async (i, member) => {
            const minutes = i.options.getInteger('minutes', true);
            await member.timeout(minutes * 60_000, audit(i));
            await log(i, member.id, 'mute', t('log.minutes', { minutes }));
            return t('mute.done', { user: `<@${member.id}>`, minutes });
        });
        act('unmute', {}, async (i, member) => {
            await member.timeout(null, audit(i));
            await log(i, member.id, 'unmute');
            return t('unmute.done', { user: `<@${member.id}>` });
        });
        act('kick', {}, async (i, member) => {
            await member.kick(audit(i));
            await log(i, member.id, 'kick');
            return t('kick.done', { user: `<@${member.id}>` });
        });
        act('ban', { away: true }, async (i, member, user) => {
            await i.guild.members.ban(user.id, { reason: audit(i), deleteMessageSeconds: (i.options.getInteger('delete_days') ?? 0) * 86_400 });
            await log(i, user.id, 'ban');
            return t('ban.done', { user: `<@${user.id}>` });
        });

        bot.command('unban', async (i) => {
            await i.deferReply({ flags: MessageFlags.Ephemeral });
            const id = i.options.getString('id', true).trim().toUpperCase();
            if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) return i.editReply(t('unban.no_id'));
            try {
                await i.guild.members.unban(id, audit(i));
            } catch (error) {
                if (error?.status === 404) return i.editReply(t('unban.not_banned'));
                throw error;
            }
            await log(i, id, 'unban');
            await i.editReply(t('unban.done'));
        });

        bot.command('clear', async (i) => {
            await i.deferReply({ flags: MessageFlags.Ephemeral });
            // Zrzur takes away many at once only while they are younger than a week.
            const gone = await i.channel.bulkDelete(i.options.getInteger('count', true), true);
            await i.editReply(gone.size ? t('clear.done', { count: gone.size }) : t('clear.none'));
        });
    },
};
