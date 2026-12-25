// From the first line in the console to a clean stop.
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { createBot } from './bot.js';
import { openMail } from './mail.js';
import { hide } from './trouble.js';

/** The intents Zrzur named in its refusal, in the names that modules use. */
export function refusedIn(reason) {
    // "Disallowed intents: PRESENCE (switched on: MESSAGE_CONTENT)"
    const part = String(reason).match(/disallowed intents:?\s*([^(.]*)/i)?.[1] ?? '';
    const names = { MESSAGE_CONTENT: 'MessageContent', SERVER_MEMBERS: 'GuildMembers', PRESENCE: 'GuildPresences' };
    const flat = (name) => name.replaceAll(/[^a-z]/gi, '').toUpperCase();
    return Object.entries(names)
        .filter(([name]) => part.split(',').some((one) => flat(one) === flat(name)))
        .map(([, ours]) => ours);
}

/** Signs in. If Zrzur refuses an intent the bot starts without the parts that need it, instead of not at all. */
export async function signIn(folder, token, options = {}) {
    const without = [];
    for (;;) {
        const bot = await createBot({ folder, token, without, ...options });
        try {
            await bot.start();
            return bot;
        } catch (error) {
            await bot.stop();
            const refused = refusedIn(error?.message).filter((one) => !without.includes(one));
            if (!refused.length) throw error;
            without.push(...refused);
            console.log(`Zrzur refused: ${refused.join(', ')}. Switch it on for your bot in the developer portal. Starting without the parts that need it.`);
        }
    }
}

export async function run(folder) {
    // Handed over as an environment variable by the panel, or read from .env. The variable of the panel wins when it is not empty.
    const given = process.env.ZRZUR_BOT_TOKEN;
    if (!given) delete process.env.ZRZUR_BOT_TOKEN;
    try {
        process.loadEnvFile(`${folder}/.env`);
    } catch {
        // There is no .env, and none is needed.
    }
    const token = (process.env.ZRZUR_BOT_TOKEN ?? '').trim();
    // Nothing the bot starts later, and no error that prints its surroundings, needs the token.
    delete process.env.ZRZUR_BOT_TOKEN;
    if (!token) {
        console.log('There is no token yet. Open the page "Bot" in your panel and paste it there, or write ZRZUR_BOT_TOKEN=... into a file called .env.');
        // Opened on the page a moment ago: the bot may be tried without a token.
        const opened = await stat(join(folder, 'data', 'ask', 'open')).catch(() => null);
        if (!opened || Date.now() - opened.mtimeMs > 600_000) {
            process.exitCode = 1;
            return;
        }
        console.log('Only the play area is open, for an hour at most.');
        openMail(folder, null);
        setTimeout(() => process.exit(0), 3_600_000);
        for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
        return;
    }

    let bot;
    let stopping = false;
    const stop = async () => {
        if (stopping) return;
        stopping = true;
        console.log('Stopping: saying goodbye to Zrzur and writing down what the bot remembers.');
        // Zrzur is told, and nothing that was counted is lost. A connection that hangs does not hold up the stop.
        await Promise.race([bot?.stop(), wait(5000)]);
        console.log('Stopped.');
        process.exit(0);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    // A fault nobody thought of is written down; one broken message does not take the bot away from everybody.
    process.on('unhandledRejection', (error) => (bot ? bot.trouble(error) : console.error(hide(error?.stack ?? error, token))));

    // Zrzur may be away for a moment, for example while it is updated. Then the bot waits instead of giving up.
    for (let pause = 5; ; pause = Math.min(pause * 2, 300)) {
        try {
            bot = await signIn(folder, token);
            openMail(folder, bot);
            break;
        } catch (error) {
            const text = hide(error?.message ?? error, token);
            if (error?.status === 401 || /refused the bot/i.test(text)) {
                console.log('Zrzur refused the token. It is wrong, or a new one was made. Paste the current one on the page "Bot".');
                process.exitCode = 1;
                return process.exit();
            }
            // A fault in the code does not go away by waiting.
            if (error instanceof SyntaxError || error instanceof ReferenceError) {
                console.log(hide(error.stack, token));
                return process.exit(1);
            }
            const away = error?.status >= 500 || error?.status === 429 || error?.status === undefined;
            console.log(`Could not sign in: ${text}`);
            if (!away) return process.exit(1);
            console.log(`Trying again in ${pause} seconds.`);
            await wait(pause * 1000);
            if (stopping) return;
        }
    }
}
