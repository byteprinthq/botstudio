// /count: counts how often it was used, for every server on its own.
export default {
    commands: () => [{ name: 'count', description: 'One more' }],
    start(bot) {
        // A file in data/. Change store.data, then call store.save().
        const store = bot.store('counter');
        bot.command('count', async (i) => {
            store.data[i.guild.id] = (store.data[i.guild.id] ?? 0) + 1;
            store.save();
            await i.reply(`This is number ${store.data[i.guild.id]}.`);
        });
    },
};
