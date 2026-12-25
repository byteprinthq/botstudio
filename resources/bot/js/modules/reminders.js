// "Remind me in 2 hours." Kept over a restart; what fell due while the bot was off comes when it is back.
import { MessageFlags } from '@zrzur/sdk/bot';
import { cut, plain, seconds } from '../lib/text.js';

const LONGEST = 366 * 86_400;

export default {
    defaults: { most: 25 },
    needs: () => ({ rights: ['ViewChannel', 'SendMessages'] }),
    commands: (options, { describe }) => [
        {
            name: 'remind',
            ...describe('command.remind'),
            options: [
                {
                    type: 'SubCommand',
                    name: 'me',
                    ...describe('command.remind.me'),
                    options: [
                        { type: 'String', name: 'time', required: true, max_length: 20, ...describe('option.time') },
                        { type: 'String', name: 'text', required: true, max_length: 500, ...describe('option.what') },
                    ],
                },
                { type: 'SubCommand', name: 'list', ...describe('command.remind.list') },
                { type: 'SubCommand', name: 'delete', ...describe('command.remind.delete'), options: [{ type: 'Integer', name: 'number', required: true, min_value: 1, max_value: 100, ...describe('option.number') }] },
            ],
        },
    ],
    start(bot, options) {
        const { t } = bot;
        const store = bot.store('reminders');
        const all = (store.data.all ??= []);
        const mine = (user) => all.filter((one) => one.user === user).sort((a, b) => a.at - b.at);

        bot.command(
            'remind',
            async (i) => {
                const quietly = (content) => i.reply({ content, flags: MessageFlags.Ephemeral });
                const what = i.options.getSubcommand();
                const own = mine(i.user.id);
                if (what === 'me') {
                    const time = seconds(i.options.getString('time', true));
                    if (!time || time > LONGEST) return quietly(t('time.wrong'));
                    if (own.length >= options.most) return quietly(t('remind.full', { count: options.most }));
                    const at = bot.now() + time * 1000;
                    all.push({ user: i.user.id, room: i.channelId, text: i.options.getString('text', true), at });
                    store.save();
                    return quietly(t('remind.set', { time: `<t:${Math.floor(at / 1000)}:f>` }));
                }
                if (what === 'delete') {
                    const one = own[i.options.getInteger('number', true) - 1];
                    if (!one) return quietly(t('remind.no_such'));
                    all.splice(all.indexOf(one), 1);
                    store.save();
                    return quietly(t('remind.deleted'));
                }
                const lines = own.map((one, at) => `${at + 1}. <t:${Math.floor(one.at / 1000)}:f> ${plain(cut(one.text, 80))}`);
                while (lines.join('\n').length > 1900) lines.pop();
                await quietly(lines.join('\n') || t('remind.none'));
            },
            { private: true },
        );

        bot.every(5, async () => {
            for (const one of all.filter((due) => due.at <= bot.now())) {
                // Taken off the list first: a room that is gone must not make it come again and again.
                all.splice(all.indexOf(one), 1);
                store.save();
                const room = bot.client.channels.cache.get(one.room);
                if (room?.isSendable()) await room.send(t('remind.now', { user: `<@${one.user}>`, text: plain(one.text) }));
            }
        });
    },
};
