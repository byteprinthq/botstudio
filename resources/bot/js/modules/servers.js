// How game servers are doing: on request, and as a message that keeps itself up to date.
import { EmbedBuilder, MessageFlags } from '@zrzur/sdk/bot';
import { ask } from '../lib/game.js';
import { cut, plain } from '../lib/text.js';

export default {
    // servers: [{ name: 'Survival', kind: 'minecraft' or 'source', address: 'play.example.com:25565' }]
    defaults: { servers: [], room: '', minutes: 5 },
    needs: () => ({ rights: ['ViewChannel', 'SendMessages', 'EmbedLinks', 'ReadMessageHistory'] }),
    commands: (options, { describe }) => (options.servers.length ? [{ name: 'servers', ...describe('command.servers') }] : []),
    start(bot, options) {
        const { t } = bot;
        const servers = options.servers.filter((one) => one?.address).slice(0, 10);
        const store = bot.store('servers');

        const card = async () => {
            const found = await Promise.all(servers.map((one) => ask(one).catch(() => null)));
            const fields = servers.map((one, at) => {
                const state = found[at];
                const lines = state ? [t('server.players', { now: state.now, most: state.most }), state.map && t('server.map', { map: plain(state.map) }), state.version && t('server.version', { version: plain(state.version) })] : [t('server.off')];
                return { name: cut(one.name || one.address, 100), value: cut(lines.filter(Boolean).join('\n'), 500), inline: true };
            });
            return { embeds: [new EmbedBuilder().setTitle(t('server.title')).addFields(fields).setTimestamp()] };
        };

        bot.command('servers', async (i) => {
            await i.deferReply();
            await i.editReply(await card());
        }, { private: true });

        const follow = async () => {
            const room = bot.room(options.room);
            if (!room || !servers.length) return;
            const next = await card();
            if (store.data.room === room.id && store.data.message) {
                try {
                    await room.messages.edit(store.data.message, next);
                    return;
                } catch (error) {
                    // Somebody deleted the message: a new one takes its place.
                    if (error?.status !== 404) throw error;
                }
            }
            const message = await room.send({ ...next, flags: MessageFlags.SuppressNotifications });
            store.data.room = room.id;
            store.data.message = message.id;
            store.save();
        };
        bot.client.once('clientReady', () => follow().catch(bot.trouble));
        bot.every(Math.max(1, options.minutes) * 60, follow);
    },
};
