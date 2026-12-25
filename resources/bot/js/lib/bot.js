// The bot itself: the connection to Zrzur, the modules, and what they share.
import { ActivityType, Client, Events, GatewayIntentBits, MessageFlags } from '@zrzur/sdk/bot';
import { publish } from './commands.js';
import { createLive } from './live.js';
import { loadModules } from './modules.js';
import { readSettings } from './settings.js';
import { createStores } from './store.js';
import { hide, tellPerson, whatHappened } from './trouble.js';
import { createWords } from './words.js';

/**
 * folder   where settings.json, data/ and commands/ are
 * memory   where data/ is, when it is another place
 * without  privileged intents Zrzur did not allow: modules that need them stay off
 * client   more options for the client of the library; the tests hand in a pretended Zrzur here
 */
export async function createBot({ folder, memory = folder, token, without = [], client: more = {}, now = Date.now }) {
    const settings = await readSettings(folder);
    const stores = createStores(memory);
    const words = await createWords(settings.language);
    const { modules, asleep } = await loadModules(folder, settings, without);

    const intents = [...new Set(['Guilds', 'GuildMessages', ...modules.flatMap((one) => one.needs.intents)])];
    const live = createLive({ folder: memory, now });
    const client = new Client({
        token,
        intents: intents.map((name) => GatewayIntentBits[name]),
        // A bot on a small server: the last 50 messages of a room are enough for everything here.
        messageCacheSize: 50,
        apiUrl: process.env.ZRZUR_API_URL || undefined,
        wsUrl: process.env.ZRZUR_WS_URL || undefined,
        presence: { status: settings.status.mode, activities: settings.status.text ? [{ name: settings.status.text, type: ActivityType.Custom }] : [] },
        rest: { timeout: 20_000 },
        ...more,
        fetch: live.watch(more.fetch ?? fetch),
        onError: (error, interaction) => bot.trouble(error, interaction),
    });
    const timers = [];

    const bot = {
        client,
        settings,
        words,
        live,
        now,
        modules,
        asleep,
        /** Words of the bot in the language of the settings: t('ticket.open', { number: 7 }) */
        t: words.say,
        /** What the bot remembers, one file for each name: bot.store('levels').data */
        store: stores.open,

        /** An event of the library. What goes wrong in it is written down and stops nobody else. */
        on: (event, handler) => client.on(event, handler),
        /** A command. Commands work on servers; { private: true } allows them in a private chat with the bot too. */
        command: (name, handler, { private: alone = false } = {}) =>
            client.command(name, async (i) => {
                if (!i.guild && !alone) return bot.whisper(i, words.say('only_on_server'));
                await handler(i);
            }),
        /** A button or menu. A name that ends in ":" stands for every id that begins with it. */
        press: (id, handler) => client.component(id, handler),
        form: (id, handler) => client.modal(id, handler),
        suggest: (command, option, handler) => client.autocomplete(command, option, handler),
        /** Again and again, until the bot stops. */
        every: (seconds, handler) => {
            const run = async () => {
                try {
                    await handler();
                } catch (error) {
                    bot.trouble(error);
                }
            };
            timers.push(setInterval(run, seconds * 1000));
        },

        /** An answer only the person sees, whether the bot has answered already or not. */
        whisper: (i, content) => {
            if (i.deferred && !i.replied) return i.editReply({ content });
            return i.replied || i.deferred ? i.followUp({ content, flags: MessageFlags.Ephemeral }) : i.reply({ content, flags: MessageFlags.Ephemeral });
        },
        /** A room by its id, if the bot can see it and write there. With a server: only a room of that server. */
        room: (id, guild) => {
            const room = id ? client.channels.cache.get(id) : undefined;
            return room?.isSendable() && (!guild || room.guildId === guild.id) ? room : undefined;
        },

        /** Something went wrong: the console and the page "Bot" get it in plain words, and so does the person who waits for an answer. */
        trouble: (error, interaction) => {
            const what = whatHappened(error);
            live.wrong(what);
            console.error(hide(`${what.text}${what.file ? ` (${what.file}:${what.line})` : ''}`, token));
            if (interaction) tellPerson(bot, interaction, what).catch(() => {});
        },

        start: async () => {
            for (const module of modules) await module.start(bot, module.options);
            live.follow(client, modules);
            await client.login(token);
            const count = client.guilds.cache.size;
            const { published, commands } = await publish(bot, memory);
            for (const one of asleep) console.log(`Off for now: ${one.id}. It needs ${one.intents.join(', ')}, which is not switched on in the developer portal.`);
            if (settings.trouble) console.log(settings.trouble);
            // The panel waits for the words "is online in" before it shows the server as running.
            console.log(`${client.user.username} is online in ${count} ${count === 1 ? 'server' : 'servers'} with ${commands} ${commands === 1 ? 'command' : 'commands'}${published ? ', now registered with Zrzur' : ''}.`);
            live.save(bot);
            timers.push(setInterval(() => live.save(bot), 10_000));
        },
        stop: async () => {
            timers.splice(0).forEach(clearInterval);
            client.destroy();
            await live.save(bot, true);
            await stores.close();
        },
    };
    client.on(Events.GuildCreate, () => live.touch());
    client.on(Events.GuildDelete, () => live.touch());
    // Taken off a server: Zrzur says so as "a member left", and the library (2.5) goes on listing the server.
    client.on(Events.GuildMemberRemove, ({ id, guild }) => {
        if (id !== client.user?.id) return;
        for (const room of guild.channels.cache.keys()) client.channels.cache.delete(room);
        client.guilds.cache.delete(guild.id);
        live.touch();
    });
    return bot;
}
