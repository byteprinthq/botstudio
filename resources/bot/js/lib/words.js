// What the bot says, from words/<language>.json. A word that a language lacks comes in English.
import { readFile } from 'node:fs/promises';
import { LANGUAGES } from './settings.js';

const read = async (language) => JSON.parse(await readFile(new URL(`../words/${language}.json`, import.meta.url), 'utf8'));

export async function createWords(language) {
    const all = Object.fromEntries(await Promise.all(LANGUAGES.map(async (one) => [one, await read(one).catch(() => ({}))])));
    const say = (key, values = {}, inLanguage = language) =>
        (all[inLanguage]?.[key] ?? all.en[key] ?? key).replaceAll(/\{(\w+)\}/g, (whole, name) => String(values[name] ?? whole));
    return {
        language,
        say,
        /** The description of a command or option. Zrzur shows it to each person in their own language. */
        describe: (key) => ({
            description: say(key, {}, 'en'),
            description_localizations: Object.fromEntries(LANGUAGES.filter((one) => one !== 'en' && all[one][key]).map((one) => [one, all[one][key]])),
        }),
    };
}
