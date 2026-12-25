// Answers to questions that come again and again: by command, and by itself when somebody writes certain words.
import { EmbedBuilder, Events } from '@zrzur/sdk/bot';
import { cut } from '../lib/text.js';

const flat = (text) => String(text).toLowerCase().normalize('NFKD').replaceAll(/\p{M}/gu, '').replaceAll(/\s+/g, ' ').trim();

export default {
    // entries: [{ question: 'How do I join?', answer: '...', words: ['how to join', 'ip'] }]
    defaults: { entries: [], listen: false, pause: 60 },
    needs: (options) => ({ intents: options.listen ? ['MessageContent'] : [], rights: ['ViewChannel', 'SendMessages', 'EmbedLinks'] }),
    commands: (options, { describe }) =>
        options.entries.length ? [{ name: 'faq', ...describe('command.faq'), options: [{ type: 'String', name: 'question', required: true, autocomplete: true, max_length: 100, ...describe('option.faq') }] }] : [],
    start(bot, options) {
        const entries = options.entries.filter((one) => one?.question && one?.answer).slice(0, 100);
        const answer = (one) => ({ embeds: [new EmbedBuilder().setTitle(cut(one.question, 100)).setDescription(cut(one.answer, 2000))] });

        bot.suggest('faq', 'question', (i) => {
            const typed = flat(i.options.getFocused());
            return entries
                .filter((one) => flat(one.question).includes(typed))
                .slice(0, 25)
                .map((one) => ({ name: cut(one.question, 100), value: cut(one.question, 100) }));
        });
        bot.command(
            'faq',
            async (i) => {
                const typed = flat(i.options.getString('question', true));
                const one = entries.find((entry) => flat(cut(entry.question, 100)) === typed) ?? entries.find((entry) => flat(entry.question).includes(typed));
                if (!one) return bot.whisper(i, bot.t('faq.none'));
                await i.reply(answer(one));
            },
            { private: true },
        );

        if (!options.listen) return;
        const last = new Map();
        const words = entries.map((one) => (one.words ?? []).map(flat).filter((word) => word.length > 1));
        bot.on(Events.MessageCreate, async (message) => {
            if (!message.guild || message.author?.bot || !message.content) return;
            const text = ` ${flat(message.content).replaceAll(/[^\p{L}\p{N}]+/gu, ' ')} `;
            const at = words.findIndex((all) => all.some((word) => text.includes(` ${word.replaceAll(/[^\p{L}\p{N}]+/gu, ' ').trim()} `)));
            if (at < 0) return;
            const key = `${message.channelId}:${at}`;
            if (bot.now() - (last.get(key) ?? 0) < options.pause * 1000) return;
            last.set(key, bot.now());
            await message.reply({ ...answer(entries[at]), allowedMentions: { repliedUser: false } });
        });
    },
};
