// /pick: a menu to choose from, and the message changes with it.
import { ActionRowBuilder, StringSelectMenuBuilder } from '@zrzur/sdk/bot';

const CHOICES = [
    { label: 'Tea', value: 'tea' },
    { label: 'Coffee', value: 'coffee' },
];

export default {
    commands: () => [{ name: 'pick', description: 'Tea or coffee' }],
    start(bot) {
        const menu = () => new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('pick').setPlaceholder('Choose one').addOptions(CHOICES));
        bot.command('pick', (i) => i.reply({ content: 'What would you like?', components: [menu()] }));
        bot.press('pick', (i) => i.update({ content: `${i.user.displayName} takes ${i.values[0]}.`, components: [menu()] }));
    },
};
