// What went wrong, in words, and where in the code. The token never appears in it.
import { fileURLToPath } from 'node:url';

const TOKEN = /zrzur_bot_[0-9A-Z]{26}\.[\w-]+/g;

/** Text without the token of the bot, or anything that looks like one. */
export const hide = (text, token = '') => {
    const plain = String(text).replaceAll(TOKEN, '[token]');
    return token.length > 8 ? plain.replaceAll(token, '[token]') : plain;
};

/** The errors of Zrzur that a person can do something about. The words are in words/<language>.json under "wrong." */
const KNOWN = {
    MissingPermission: 'permission',
    NotElevated: 'rank',
    CannotTimeoutYourself: 'yourself',
    CannotRemoveYourself: 'yourself',
    InSlowmode: 'slow',
    AutoModBlocked: 'automod',
    InteractionExpired: 'late',
    NotFound: 'gone',
    UnknownChannel: 'gone',
    UnknownMessage: 'gone',
    UnknownUser: 'gone',
    TooManyChannels: 'full',
    TooManyRoles: 'full',
};

const root = fileURLToPath(new URL('..', import.meta.url));

/** The first line of the stack that is in the folder of the bot and not in a library. */
function place(stack) {
    for (const line of String(stack ?? '').split('\n').slice(1)) {
        const found = line.match(/(?:\(|at |async )((?:file:\/\/)?[^()\s][^()]*?):(\d+):\d+\)?$/);
        if (!found) continue;
        let path = found[1];
        try {
            if (path.startsWith('file:')) path = fileURLToPath(path);
        } catch {
            continue;
        }
        if (path.startsWith(root) && !path.includes('node_modules')) return { file: path.slice(root.length).replaceAll('\\', '/'), line: Number(found[2]) };
    }
    return {};
}

/** The connection to Zrzur reports its faults as plain objects: { type: 'server', data: { type: 'DatabaseError' } }. */
function told(error) {
    if (error === null || typeof error !== 'object' || error instanceof Error || error.message) return error;
    const word = [error.data?.type, error.error?.message, error.data?.message, error.type].find((one) => typeof one === 'string' && one) ?? 'unknown';
    return { name: 'Connection', connection: true, message: `The connection to Zrzur reports a fault: ${word}` };
}

/** Something the owner should put right that is no fault in the code: bot.trouble(known('rank', 'The role stands too high')) */
export const known = (kind, text) => Object.assign(new Error(text), { known: kind });

export function whatHappened(error) {
    error = told(error);
    if (error?.known) return { kind: error.known, type: 'Known', text: hide(error.message).slice(0, 400), detail: '' };
    const where = place(error?.stack);
    // The way to Zrzur was cut in the middle of a request. The same words from a file of the bot mean another website.
    const cut = error instanceof TypeError && error.message === 'fetch failed' && !where.file;
    const type = error?.status ? String(error.type ?? 'Unknown') : String(error?.name ?? 'Error');
    return {
        kind: error?.connection || cut ? 'away' : error?.status === 429 && type !== 'InSlowmode' ? 'limit' : error?.status >= 500 ? 'away' : (KNOWN[type] ?? (error?.status ? 'refused' : 'code')),
        type,
        text: hide(error?.message ?? error).slice(0, 400),
        // Which right is missing, as Zrzur names it.
        detail: hide(error?.detail ?? '').slice(0, 200),
        ...where,
    };
}

/** Whoever pressed a button or used a command gets a sentence, not silence. */
export async function tellPerson(bot, interaction, what) {
    if (what.kind === 'late' || interaction.isAutocomplete?.()) return;
    await bot.whisper(interaction, bot.t(`wrong.${what.kind}`));
}
