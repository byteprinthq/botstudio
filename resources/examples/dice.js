// /dice sides: throws a dice.
export default {
    commands: () => [{ name: 'dice', description: 'Throw a dice', options: [{ type: 'Integer', name: 'sides', description: 'How many sides it has', min_value: 2, max_value: 1000 }] }],
    start(bot) {
        bot.command(
            'dice',
            async (i) => {
                const sides = i.options.getInteger('sides') ?? 6;
                await i.reply(`You threw ${1 + Math.floor(Math.random() * sides)} of ${sides}.`);
            },
            // Works in a private chat with the bot too.
            { private: true },
        );
    },
};
