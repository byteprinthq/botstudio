// /info: numbers of the server.
import { EmbedBuilder } from '@zrzur/sdk/bot';

export default {
    commands: () => [{ name: 'info', description: 'Numbers of this server' }],
    start(bot) {
        bot.command('info', async (i) => {
            const card = new EmbedBuilder().setTitle(i.guild.name).addFields({ name: 'Members', value: String(i.guild.memberCount), inline: true }, { name: 'Roles', value: String(i.guild.roles.cache.size), inline: true });
            await i.reply({ embeds: [card] });
        });
    },
};
