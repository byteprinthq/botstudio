// The page "Bot" asks the running bot for something: it puts data/ask/ask.json there, the bot answers with data/ask/answer.json.
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { known, whatHappened } from './trouble.js';

/** Looks every second whether there is a question. bot may be null: without a token only the play area answers. */
export function openMail(folder, bot) {
    const place = join(folder, 'data', 'ask');
    const ask = join(place, 'ask.json');
    let busy = false;
    const answer = async (id, body) => {
        await writeFile(join(place, 'answer.new'), JSON.stringify({ id, ...body }));
        await rename(join(place, 'answer.new'), join(place, 'answer.json'));
    };
    const look = async () => {
        if (busy) return;
        busy = true;
        let given;
        try {
            const text = await readFile(ask, 'utf8').catch(() => null);
            if (text === null) return;
            given = JSON.parse(text);
            await unlink(ask);
            if (typeof given.id !== 'string') return;
            if (given.do === 'play') {
                // Written by the page beside this file, when the play area is opened for the first time.
                const { play } = await import('./play.js');
                await answer(given.id, await play(folder, given));
            } else if (given.do === 'send' && bot) {
                // Nothing of one's own is set up: the message cannot be there either.
                if (!bot.post) throw known('gone', bot.t('own.gone'));
                await answer(given.id, await bot.post(given.message, given.room));
            } else await answer(given.id, { wrong: { kind: 'off', text: '' } });
        } catch (error) {
            // Half written: the next look reads it whole.
            if (given) await answer(given.id, { wrong: whatHappened(error) }).catch(() => {});
        } finally {
            busy = false;
        }
    };
    const begin = mkdir(place, { recursive: true }).catch(() => {});
    const timer = setInterval(() => begin.then(look), 1000);
    return { close: () => clearInterval(timer) };
}
