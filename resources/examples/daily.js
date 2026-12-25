// Writes something every day at nine o'clock (UTC). Put the id of a channel into ROOM.
const ROOM = '';
const HOUR = 9;

export default {
    start(bot) {
        // What was done last is remembered, also when the bot starts anew.
        const store = bot.store('daily');
        bot.every(30, async () => {
            const time = new Date(bot.now());
            const today = time.toISOString().slice(0, 10);
            if (time.getUTCHours() !== HOUR || store.data.last === today) return;
            const room = bot.room(ROOM);
            if (!room) return;
            store.data.last = today;
            store.save();
            await room.send('Good morning!');
        });
    },
};
