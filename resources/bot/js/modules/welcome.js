// Greets people who join, says goodbye, and gives them a role.
import { EmbedBuilder, Events } from '@zrzur/sdk/bot';
import { whyNotRole } from '../lib/people.js';
import { colour, cut, plain, put } from '../lib/text.js';
import { known } from '../lib/trouble.js';

export default {
    defaults: {
        room: '',
        text: 'Welcome {user} to {server}! You are member number {count}.',
        card: false,
        title: 'Welcome',
        colour: '#a03058',
        goodbye: false,
        goodbye_room: '',
        goodbye_text: '{name} has left {server}.',
        role: '',
    },
    needs: (options) => ({
        intents: ['GuildMembers'],
        rights: ['ViewChannel', 'SendMessages', ...(options.card ? ['EmbedLinks'] : []), ...(options.role ? ['AssignRoles'] : [])],
    }),
    start(bot, options) {
        const values = (member) => ({ user: `<@${member.id}>`, name: plain(member.displayName), server: plain(member.guild.name), count: member.guild.memberCount });

        bot.on(Events.GuildMemberAdd, async (member) => {
            if (member.id === bot.client.user.id) return;
            // Rooms belong to one server; on the others the bot stays quiet.
            const room = bot.room(options.room, member.guild);
            if (room && options.text.trim()) {
                const text = cut(put(options.text, values(member)), 2000);
                await room.send(
                    options.card
                        ? { content: `<@${member.id}>`, embeds: [new EmbedBuilder().setTitle(cut(options.title || member.guild.name, 100)).setDescription(text).setColor(colour(options.colour))] }
                        : text,
                );
            }
            if (options.role && member.guild.roles.cache.has(options.role) && !member.user.bot) {
                const why = await whyNotRole(member.guild, options.role);
                if (why) bot.trouble(known('rank', bot.t(why)));
                else await member.roles.add(options.role, 'Welcome');
            }
        });

        bot.on(Events.GuildMemberRemove, async (member) => {
            if (!options.goodbye || member.id === bot.client.user.id) return;
            const room = bot.room(options.goodbye_room || options.room, member.guild);
            if (room && options.goodbye_text.trim()) await room.send(cut(put(options.goodbye_text, values(member)), 2000));
        });
    },
};
