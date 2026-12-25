// What was put together on the page "Bot" without code: messages with buttons, forms, and commands.
import { EmbedBuilder, LabelBuilder, MessageFlags, ModalBuilder, TextInputStyle } from '@zrzur/sdk/bot';
import { compose, fillIn } from '../lib/message.js';
import { isOwner, memberOf, whyNotRole } from '../lib/people.js';
import { cut, plain, put } from '../lib/text.js';
import { known } from '../lib/trouble.js';

const RIGHTS = { KickMembers: 6, BanMembers: 7, ModerateMembers: 8, AssignRoles: 9, ManageMessages: 23, ManageChannels: 0, ManageGuild: 1 };

export default {
    defaults: { messages: [], forms: [], commands: [] },
    needs: (options) => {
        const steps = [...options.commands, ...options.messages.flatMap((one) => [...(one.buttons ?? []), ...(one.menu ?? [])])];
        return { rights: ['ViewChannel', 'SendMessages', 'EmbedLinks', ...(steps.some((one) => one.do === 'role') ? ['AssignRoles'] : [])] };
    },
    commands: (options) =>
        options.commands
            .filter((one) => one.name && one.about)
            .map((one) => {
                const texts = (key) => Object.fromEntries((one.texts ?? []).filter((text) => text[key]).map((text) => [text.language, text[key]]));
                return {
                    name: one.name,
                    description: one.about,
                    name_localizations: texts('name'),
                    description_localizations: texts('about'),
                    ...(one.rights in RIGHTS ? { default_member_permissions: 2 ** RIGHTS[one.rights] } : {}),
                    // Zrzur wants the fields that must be filled in first.
                    options: (one.options ?? [])
                        .filter((option) => option.name && option.about)
                        .sort((a, b) => Number(b.must) - Number(a.must))
                        .map((option) => ({
                            type: option.kind,
                            name: option.name,
                            description: option.about,
                            required: option.must === true,
                            ...(option.kind === 'String' && option.choices?.length ? { choices: option.choices.map((name) => ({ name, value: name })) } : {}),
                        })),
                };
            }),
    start(bot, options) {
        const { t } = bot;
        const find = (list, id) => options[list].find((one) => one.id === id);
        const values = (i, more = {}) => ({ user: `<@${i.user.id}>`, name: plain(i.user.displayName), server: plain(i.guild?.name ?? ''), count: i.guild?.memberCount ?? '', ...more });
        const body = (message, given) => fillIn(compose(message), (text) => put(text, given));

        /** What a button, a menu or a command does. */
        async function act(i, step, given = values(i)) {
            const flags = step.private === false ? undefined : MessageFlags.Ephemeral;
            if (step.do === 'text') return i.reply({ content: cut(put(step.text, given), 2000), flags });
            if (step.do === 'message') {
                const message = find('messages', step.message);
                return message ? i.reply({ ...body(message, given), flags }) : bot.whisper(i, t('own.gone'));
            }
            if (step.do === 'form') {
                const form = find('forms', step.form);
                if (!form?.questions?.length) return bot.whisper(i, t('own.gone'));
                const modal = new ModalBuilder().setCustomId(`own-form:${form.id}`).setTitle(cut(form.title || form.name, 45));
                form.questions.slice(0, 5).forEach((one, at) =>
                    modal.addLabelComponents(
                        new LabelBuilder()
                            .setLabel(cut(one.label, 45))
                            .setTextInputComponent((input) => input.setCustomId(`q${at}`).setStyle(one.long ? TextInputStyle.Paragraph : TextInputStyle.Short).setRequired(one.must === true).setMaxLength(one.long ? 900 : 200)),
                    ),
                );
                return i.showModal(modal);
            }
            if (step.do === 'role') {
                if (!i.guild) return bot.whisper(i, t('only_on_server'));
                await i.deferReply({ flags: MessageFlags.Ephemeral });
                const why = isOwner(i.guild, i.user.id) ? 'role.owner' : await whyNotRole(i.guild, step.role);
                if (why) return i.editReply(t(why));
                const member = await memberOf(i.guild, i.user.id);
                const has = member.roles.cache.has(step.role);
                await member.roles[has ? 'remove' : 'add'](step.role);
                return i.editReply(t(has ? 'roles.removed' : 'roles.added', { roles: `<%${step.role}>` }));
            }
            return bot.whisper(i, t('own.gone'));
        }

        for (const one of options.commands) {
            if (!one.name || !one.about) continue;
            bot.command(
                one.name,
                (i) => {
                    const given = {};
                    for (const { name } of one.options ?? []) {
                        const value = i.options.get(name)?.value ?? '';
                        const kind = one.options.find((option) => option.name === name).kind;
                        given[name] = value === '' ? '' : ({ User: `<@${value}>`, Role: `<%${value}>`, Channel: `<#${value}>` }[kind] ?? plain(value));
                    }
                    return act(i, one, values(i, given));
                },
                { private: one.do !== 'role' },
            );
        }
        bot.press('own:', (i) => {
            const [, message, id] = i.customId.split(':');
            const step = find('messages', message)?.buttons?.find((one) => one.id === id);
            return step ? act(i, step) : bot.whisper(i, t('own.gone'));
        });
        bot.press('own-menu:', (i) => {
            const step = find('messages', i.customId.split(':')[1])?.menu?.find((one) => one.id === i.values[0]);
            return step ? act(i, step) : bot.whisper(i, t('own.gone'));
        });
        bot.form('own-form:', async (i) => {
            const form = find('forms', i.customId.split(':')[1]);
            if (!form) return bot.whisper(i, t('own.gone'));
            await i.deferReply({ flags: MessageFlags.Ephemeral });
            const room = bot.room(form.room, i.guild ?? undefined);
            if (!room) {
                bot.trouble(known('gone', `${form.name}: ${t('own.no_room')}`));
                return i.editReply(t('own.no_room'));
            }
            const card = new EmbedBuilder().setTitle(cut(form.title || form.name, 100)).setDescription(`<@${i.user.id}>`).setTimestamp();
            form.questions.slice(0, 5).forEach((one, at) => card.addFields({ name: cut(one.label, 100), value: cut(plain(i.fields.getTextInputValue(`q${at}`) || '-'), 1000) }));
            await room.send({ embeds: [card] });
            await i.editReply(cut(put(form.thanks, values(i)) || t('own.sent'), 1000));
        });

        /** For the page: a message goes into a room now. */
        bot.post = async (id, place) => {
            const message = find('messages', id);
            const room = bot.room(place);
            if (!message) throw known('gone', t('own.gone'));
            if (!room) throw known('gone', t('own.no_room'));
            const guild = room.guild;
            const sent = await room.send(body(message, { server: plain(guild?.name ?? ''), count: guild?.memberCount ?? '' }));
            return { message: sent.id };
        };
    },
};
