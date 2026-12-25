// Roles that people take themselves, by buttons or from a menu.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags, PermissionFlagsBits as Can, StringSelectMenuBuilder } from '@zrzur/sdk/bot';
import { isOwner, memberOf, whyNotRole } from '../lib/people.js';
import { cut } from '../lib/text.js';

const MOST = 25;

export default {
    // panels: [{ id: 'a1', name: 'games', title: 'Your games', text: '', look: 'buttons' or 'menu', one: false, roles: [{ role: '01J...', label: 'Chess', emoji: '' }] }]
    defaults: { panels: [] },
    needs: () => ({ rights: ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AssignRoles'] }),
    commands(options, { describe }) {
        const names = options.panels.map((one) => String(one.name)).filter(Boolean).slice(0, MOST);
        if (!names.length) return [];
        return [
            {
                name: 'role-panel',
                default_member_permissions: Can.AssignRoles,
                ...describe('command.role-panel'),
                options: [{ type: 'String', name: 'panel', required: true, choices: [...new Set(names)].map((name) => ({ name: cut(name, 100), value: cut(name, 100) })), ...describe('option.panel') }],
            },
        ];
    },
    start(bot, options) {
        const { t } = bot;
        const panel = (name) => options.panels.find((one) => cut(one.name, 100) === name);
        const offered = (one) => (one?.roles ?? []).filter((role) => role?.role).slice(0, MOST);
        // The name of a panel may be long or in any script; the id of a button may not. So each panel has a short id; without one its first role stands for it.
        const idOf = (one) => (/^[a-z0-9]{1,20}$/.test(one.id) ? one.id : String(offered(one)[0]?.role ?? ''));
        const byId = (id) => options.panels.find((one) => idOf(one) === id);

        bot.command('role-panel', async (i) => {
            const one = panel(i.options.getString('panel', true));
            const roles = offered(one).filter(({ role }) => i.guild.roles.cache.has(role));
            if (!roles.length) return bot.whisper(i, t('roles.empty'));
            await i.deferReply({ flags: MessageFlags.Ephemeral });
            for (const { role } of roles) {
                const why = await whyNotRole(i.guild, role);
                if (why) return i.editReply(`${i.guild.roles.cache.get(role).name}: ${t(why)}`);
            }
            const label = (role) => cut(role.label || i.guild.roles.cache.get(role.role).name, 80);
            const rows = [];
            if (one.look === 'menu') {
                const menu = new StringSelectMenuBuilder().setCustomId(`role-menu:${idOf(one)}`).setPlaceholder(t('roles.choose')).setMinValues(0).setMaxValues(one.one ? 1 : roles.length);
                menu.addOptions(roles.map((role) => ({ label: label(role), value: role.role, ...(role.emoji ? { emoji: role.emoji } : {}) })));
                rows.push(new ActionRowBuilder().addComponents(menu));
            } else {
                for (let at = 0; at < roles.length; at += 5) {
                    const buttons = roles.slice(at, at + 5).map((role) => {
                        const button = new ButtonBuilder().setCustomId(`role:${idOf(one)}:${role.role}`).setLabel(label(role)).setStyle(ButtonStyle.Secondary);
                        return role.emoji ? button.setEmoji(role.emoji) : button;
                    });
                    rows.push(new ActionRowBuilder().addComponents(...buttons));
                }
            }
            const card = new EmbedBuilder().setTitle(cut(one.title || one.name, 100));
            if (one.text) card.setDescription(cut(one.text, 2000));
            await i.channel.send({ embeds: [card], components: rows });
            await i.editReply(t('panel.posted'));
        });

        /** Makes the member have exactly these of the roles of the panel. Says what came of it. */
        async function set(i, one, wanted) {
            await i.deferReply({ flags: MessageFlags.Ephemeral });
            if (isOwner(i.guild, i.user.id)) return i.editReply(t('role.owner'));
            const all = offered(one).map(({ role }) => role);
            const member = await memberOf(i.guild, i.user.id);
            const has = (role) => member.roles.cache.has(role);
            const add = all.filter((role) => wanted.includes(role) && !has(role));
            const remove = all.filter((role) => !wanted.includes(role) && has(role));
            // Asked at every press: since the message was posted the role may have been given more rights.
            for (const role of add) {
                const why = await whyNotRole(i.guild, role);
                if (why) return i.editReply(t(why));
            }
            if (add.length || remove.length) {
                const keep = member.roles.cache.map((role) => role.id).filter((role) => role !== i.guild.id && !remove.includes(role));
                await member.roles.set([...keep, ...add], 'Role panel');
            }
            const lines = [];
            if (add.length) lines.push(t('roles.added', { roles: add.map((role) => `<%${role}>`).join(' ') }));
            if (remove.length) lines.push(t('roles.removed', { roles: remove.map((role) => `<%${role}>`).join(' ') }));
            await i.editReply(lines.join('\n') || t('roles.same'));
        }

        bot.press('role:', async (i) => {
            const [, id, role] = i.customId.split(':');
            const one = byId(id);
            const all = offered(one).map((of) => of.role);
            if (!all.includes(role)) return bot.whisper(i, t('roles.old'));
            const member = await memberOf(i.guild, i.user.id);
            const has = all.filter((of) => member.roles.cache.has(of));
            const wanted = has.includes(role) ? has.filter((of) => of !== role) : one.one ? [role] : [...has, role];
            await set(i, one, wanted);
        });
        bot.press('role-menu:', async (i) => {
            const one = byId(i.customId.split(':')[1]);
            if (!one) return bot.whisper(i, t('roles.old'));
            const wanted = i.values.filter((role) => offered(one).some((of) => of.role === role));
            await set(i, one, one.one ? wanted.slice(0, 1) : wanted);
        });
    },
};
