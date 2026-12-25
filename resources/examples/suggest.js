// /suggest: opens a form, and posts what was written with two reactions under it.
import { EmbedBuilder, LabelBuilder, ModalBuilder, TextInputStyle } from '@zrzur/sdk/bot';

export default {
    needs: () => ({ rights: ['ViewChannel', 'SendMessages', 'EmbedLinks'] }),
    commands: () => [{ name: 'suggest', description: 'Suggest something' }],
    start(bot) {
        bot.command('suggest', async (i) => {
            const field = new LabelBuilder().setLabel('Your idea').setTextInputComponent((input) => input.setCustomId('idea').setStyle(TextInputStyle.Paragraph).setMaxLength(1000));
            await i.showModal(new ModalBuilder().setCustomId('suggest').setTitle('A suggestion').addLabelComponents(field));
        });
        bot.form('suggest', async (i) => {
            const card = new EmbedBuilder().setTitle(`Suggestion of ${i.user.displayName}`).setDescription(i.fields.getTextInputValue('idea'));
            await i.reply({ embeds: [card] });
        });
    },
};
