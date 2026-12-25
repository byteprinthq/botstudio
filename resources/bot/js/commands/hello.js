// A command of your own. Copy this file, change it, restart the bot: the command is there.
// Everything you can use is in the guide of the library: https://github.com/zrzur/sdk-js/tree/main/docs/guide
export default {
    commands: () => [{ name: 'hello', description: 'Says hello', description_localizations: { ar: 'يلقي التحية' } }],
    start(bot) {
        bot.command('hello', async (i) => {
            await i.reply(`Hello, ${i.user.displayName}!`);
        });
    },
};
