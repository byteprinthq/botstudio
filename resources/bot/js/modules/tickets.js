// A button that opens a private room for one person and the team.
import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, Events, LabelBuilder, MessageFlags, ModalBuilder, PermissionFlagsBits as Can, TextInputStyle } from '@zrzur/sdk/bot';
import { cut, plain, put } from '../lib/text.js';

export default {
    defaults: {
        title: 'Need help?',
        text: 'Press the button and tell us what it is about. Only you and the team see the channel that opens.',
        button: 'Open a ticket',
        question: 'What is it about?',
        hello: 'Hello {user}, the team will answer here.',
        team: '',
        group: '',
        log: '',
        most: 1,
        transcript: false,
    },
    needs: (options) => ({
        intents: options.transcript ? ['MessageContent'] : [],
        rights: ['ViewChannel', 'ReadMessageHistory', 'SendMessages', 'EmbedLinks', 'ManageChannels', 'ManagePermissions', ...(options.transcript ? ['AttachFiles'] : []), ...(options.team ? ['MentionRoles'] : [])],
    }),
    commands: (options, { describe }) => [{ name: 'ticket-panel', default_member_permissions: Can.ManageChannels, ...describe('command.ticket-panel') }],
    start(bot, options) {
        const { t } = bot;
        const store = bot.store('tickets');
        const open = (store.data.open ??= {});
        const numbers = (store.data.numbers ??= {});
        const opening = new Set();
        const row = (...buttons) => new ActionRowBuilder().addComponents(...buttons);

        /** The rooms of a person that are still there. One that was deleted by hand while the bot was off is forgotten. */
        const mine = (guild, user) =>
            Object.entries(open).filter(([id, one]) => {
                if (one.server !== guild.id || one.user !== user) return false;
                if (guild.channels.cache.has(id)) return true;
                delete open[id];
                store.save();
                return false;
            });

        bot.command('ticket-panel', async (i) => {
            await i.deferReply({ flags: MessageFlags.Ephemeral });
            await i.channel.send({
                embeds: [new EmbedBuilder().setTitle(cut(options.title || t('ticket.title'), 100)).setDescription(cut(options.text, 2000) || null)],
                components: [row(new ButtonBuilder().setCustomId('ticket:open').setLabel(cut(options.button || t('ticket.title'), 80)).setStyle(ButtonStyle.Primary))],
            });
            await i.editReply(t('panel.posted'));
        });

        /** What everybody of a ticket may do in its room. Zrzur lets a bot give only what it has itself. */
        const see = (own) => ({ ViewChannel: true, ReadMessageHistory: true, SendMessages: true, EmbedLinks: true, ...(own.has('AttachFiles') ? { AttachFiles: true } : {}) });

        bot.press('ticket:open', async (i) => {
            const has = mine(i.guild, i.user.id);
            if (has.length >= Math.max(1, options.most)) {
                // Whoever left the server and came back has no way into the room any more.
                const room = i.guild.channels.cache.get(has[0][0]);
                room.permissionOverwrites.edit(i.user.id, see((await i.guild.members.fetchMe()).permissions), { type: 1 }).catch(bot.trouble);
                return bot.whisper(i, t('ticket.has', { room: `<#${room.id}>` }));
            }
            await i.showModal(
                new ModalBuilder()
                    .setCustomId('ticket:form')
                    .setTitle(t('ticket.title'))
                    .addLabelComponents(
                        new LabelBuilder()
                            .setLabel(cut(options.question || t('ticket.title'), 45))
                            .setTextInputComponent((input) => input.setCustomId('topic').setStyle(TextInputStyle.Paragraph).setMinLength(3).setMaxLength(1000)),
                    ),
            );
        });

        bot.form('ticket:form', async (i) => {
            await i.deferReply({ flags: MessageFlags.Ephemeral });
            const key = `${i.guild.id}:${i.user.id}`;
            const has = mine(i.guild, i.user.id);
            // Asked again here: the form may have been open twice.
            if (opening.has(key) || has.length >= Math.max(1, options.most)) return i.editReply(has.length ? t('ticket.has', { room: `<#${has[0][0]}>` }) : t('ticket.opening'));
            opening.add(key);
            try {
                const room = await make(i, i.fields.getTextInputValue('topic'));
                await i.editReply(t('ticket.opened', { room: `<#${room.id}>` }));
            } finally {
                opening.delete(key);
            }
        });

        async function make(i, topic) {
            const { guild, user } = i;
            const number = (numbers[guild.id] = (numbers[guild.id] ?? 0) + 1);
            const team = guild.roles.cache.has(options.team) ? options.team : null;
            const group = guild.channels.cache.get(options.group);
            const room = await guild.channels.create({ name: `ticket-${String(number).padStart(4, '0')}`, type: ChannelType.GuildText, parent: group?.type === ChannelType.GuildCategory ? group.id : undefined });
            open[room.id] = { server: guild.id, user: user.id, number, at: bot.now() };
            store.save();
            try {
                const own = (await guild.members.fetchMe()).permissions;
                const may = see(own);
                // First the bot itself, so that it never locks itself out; the room is closed to everybody before anything is written into it.
                await room.permissionOverwrites.edit(bot.client.user.id, may, { type: 1 });
                await room.permissionOverwrites.edit(guild.id, { ViewChannel: false });
                await room.permissionOverwrites.edit(user.id, may, { type: 1 });
                if (team) await room.permissionOverwrites.edit(team, may, { type: 0 });
                await room.send({
                    content: `${cut(put(options.hello, { user: `<@${user.id}>`, name: plain(user.displayName), server: plain(guild.name), number }), 1000)}${team && own.has('MentionRoles') ? `\n<%${team}>` : ''}`,
                    embeds: [new EmbedBuilder().setTitle(t('ticket.number', { number })).setDescription(plain(topic))],
                    components: [row(new ButtonBuilder().setCustomId('ticket:close').setLabel(t('ticket.close')).setStyle(ButtonStyle.Danger))],
                });
            } catch (error) {
                // Half a ticket, perhaps open to everybody, is worse than none.
                delete open[room.id];
                store.save();
                await room.delete().catch(() => {});
                throw error;
            }
            await note(guild, t('log.ticket_opened', { number }), user.id, plain(cut(topic, 500)));
            return room;
        }

        const note = async (guild, title, user, text, files) => {
            const log = bot.room(options.log, guild);
            if (!log) return;
            try {
                await log.send({ embeds: [new EmbedBuilder().setTitle(title).setDescription([`<@${user}>`, text].filter(Boolean).join('\n')).setTimestamp()], files });
            } catch (error) {
                bot.trouble(error);
            }
        };

        const mayClose = (i, one) => i.user.id === one.user || i.member.roles.cache.has(options.team) || i.memberPermissions.has(Can.ManageChannels);

        bot.press('ticket:close', async (i) => {
            const one = open[i.channelId];
            if (!one) return bot.whisper(i, t('ticket.unknown'));
            if (!mayClose(i, one)) return bot.whisper(i, t('ticket.not_yours'));
            await i.reply({ content: t('ticket.sure'), components: [row(new ButtonBuilder().setCustomId('ticket:close-now').setLabel(t('ticket.close_now')).setStyle(ButtonStyle.Danger))], flags: MessageFlags.Ephemeral });
        });

        bot.press('ticket:close-now', async (i) => {
            const one = open[i.channelId];
            if (!one || !mayClose(i, one)) return bot.whisper(i, t(one ? 'ticket.not_yours' : 'ticket.unknown'));
            await i.update({ content: t('ticket.closing'), components: [] });
            const files = options.transcript && bot.room(options.log, i.guild) ? [new AttachmentBuilder(new TextEncoder().encode(await transcript(i.channel)), { name: `ticket-${one.number}.txt` })] : undefined;
            await i.channel.delete(`Ticket ${one.number}`);
            delete open[i.channelId];
            store.save();
            await note(i.guild, t('log.ticket_closed', { number: one.number }), one.user, `${t('log.by')}: <@${i.user.id}>`, files);
        });

        /** The last 500 messages as text, oldest first. */
        async function transcript(room) {
            const lines = [];
            let before;
            for (let page = 0; page < 5; page++) {
                const some = [...(await room.messages.fetch({ limit: 100, before })).values()];
                for (const one of some) lines.unshift(`${one.createdAt.toISOString()} ${one.author?.username ?? '?'}: ${one.content || (one.attachments?.size ? '[file]' : '[card]')}`);
                if (some.length < 100) break;
                before = some.at(-1).id;
            }
            return `${lines.join('\n')}\n`;
        }

        // Deleted by hand: the person may open a new one.
        bot.on(Events.ChannelDelete, (room) => {
            if (open[room.id]) {
                delete open[room.id];
                store.save();
            }
        });
    },
};
