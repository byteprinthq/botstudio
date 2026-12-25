// settings.json, which the page "Bot" writes. It may be missing, broken or half written: the bot starts all the same.
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const LANGUAGES = ['en', 'ar', 'de', 'fr', 'es', 'ru', 'zh-Hans'];
const MODES = ['online', 'idle', 'dnd', 'invisible'];

const read = async (path) => {
    const all = JSON.parse(await readFile(path, 'utf8'));
    if (typeof all !== 'object' || all === null || Array.isArray(all)) throw new TypeError('not a list of settings');
    return all;
};

export async function readSettings(folder) {
    const file = join(folder, 'settings.json');
    const good = join(folder, 'data', 'settings.last.json');
    let all = {};
    let trouble = '';
    try {
        all = await read(file);
        await mkdir(join(folder, 'data'), { recursive: true });
        await copyFile(file, good).catch(() => {});
    } catch (error) {
        if (error.code !== 'ENOENT') {
            all = await read(good).catch(() => ({}));
            trouble = 'settings.json cannot be read. The bot runs with the last settings that worked. Save them again on the page "Bot".';
        }
    }
    return {
        language: LANGUAGES.includes(all.language) ? all.language : 'en',
        status: { mode: MODES.includes(all.status?.mode) ? all.status.mode : 'online', text: String(all.status?.text ?? '').slice(0, 128) },
        // Commands are registered with Zrzur when they have changed. Off: only the page "Bot" does it.
        publish: all.publish !== false,
        modules: typeof all.modules === 'object' && all.modules !== null ? all.modules : {},
        trouble,
    };
}

/** The settings of a module over what it does by itself. A value of another kind than expected is left out. */
export function fill(defaults, given) {
    const kind = (value) => (Array.isArray(value) ? 'list' : value === null ? 'nothing' : typeof value);
    const result = structuredClone(defaults);
    for (const key of Object.keys(defaults)) {
        if (given?.[key] !== undefined && kind(given[key]) === kind(defaults[key])) result[key] = given[key];
    }
    return result;
}
