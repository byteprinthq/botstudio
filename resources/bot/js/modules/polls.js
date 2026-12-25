// Polls, with Zrzur's own voting: one line and everybody can vote.
import { MessageFlags } from '@zrzur/sdk/bot';
import { cut } from '../lib/text.js';

const HOURS = [1, 4, 8, 24, 72, 168, 336];

export default {
    defaults: { hours: 24, managers_only: false },
    needs: () => ({ rights: ['ViewChannel', 'SendMessages', 'EmbedLinks', 'CreatePolls'] }),
    commands: (options, { describe }) => [
        {
            name: 'poll',
            // Manage Messages, when only the team may start one.
            ...(options.managers_only ? { default_member_permissions: 1 << 23 } : {}),
            ...describe('command.poll'),
            options: [
                { type: 'String', name: 'question', required: true, max_length: 300, ...describe('option.question') },
                { type: 'String', name: 'answers', required: true, max_length: 600, ...describe('option.answers') },
                { type: 'Integer', name: 'hours', choices: HOURS.map((hours) => ({ name: hours < 48 ? `${hours} h` : `${hours / 24} d`, value: hours })), ...describe('option.hours') },
                { type: 'Boolean', name: 'several', ...describe('option.several') },
            ],
        },
    ],
    start(bot, options) {
        const { t } = bot;
        bot.command('poll', async (i) => {
            const answers = [...new Set(i.options.getString('answers', true).split(/[,،;؛\n]/).map((one) => one.trim()).filter(Boolean))];
            if (answers.length < 2 || answers.length > 10) return bot.whisper(i, t('poll.answers'));
            if (answers.some((one) => [...one].length > 55)) return bot.whisper(i, t('poll.long'));
            await i.deferReply({ flags: MessageFlags.Ephemeral });
            const hours = i.options.getInteger('hours') ?? options.hours;
            // An answer to a command cannot hold a poll, so it goes into the room as a message of its own.
            await i.channel.send({
                poll: {
                    question: { text: cut(i.options.getString('question', true), 300) },
                    answers: answers.map((text) => ({ text })),
                    duration: HOURS.includes(hours) ? hours : 24,
                    allowMultiselect: i.options.getBoolean('several') ?? false,
                },
            });
            await i.editReply(t('poll.posted'));
        });
    },
};
