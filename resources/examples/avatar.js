// /avatar member: shows the picture of somebody.
import { EmbedBuilder } from '@zrzur/sdk/bot';

export default {
    commands: () => [{ name: 'avatar', description: 'Show the picture of a member', options: [{ type: 'User', name: 'member', description: 'Whose picture' }] }],
    start(bot) {
        bot.command('avatar', async (i) => {
            const user = i.options.getUser('member') ?? i.user;
            await i.reply({ embeds: [new EmbedBuilder().setTitle(user.displayName).setImage(user.displayAvatarURL())] });
        });
    },
};
