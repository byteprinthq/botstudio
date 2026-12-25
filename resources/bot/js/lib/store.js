// What the bot remembers: one JSON file for each name in data/. Good for thousands of entries, not for millions.
import { mkdirSync, readFileSync, renameSync } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function createStores(folder) {
    const place = join(folder, 'data');
    const all = new Map();

    const open = (name) => {
        if (!/^[a-z][a-z-]{0,30}$/.test(name)) throw new TypeError(`"${name}" is no name for a store`);
        if (all.has(name)) return all.get(name);
        mkdirSync(place, { recursive: true });
        const file = join(place, `${name}.json`);
        let data = {};
        try {
            data = JSON.parse(readFileSync(file, 'utf8'));
            if (typeof data !== 'object' || data === null) throw new SyntaxError('not an object');
        } catch (error) {
            if (error.code !== 'ENOENT') {
                // Never write over something that could still be saved by hand.
                const aside = `${name}.broken-${Date.now()}.json`;
                renameSync(file, join(place, aside));
                console.error(`data/${name}.json cannot be read. It was put aside as data/${aside}, and the bot begins anew there.`);
                data = {};
            }
        }
        let timer;
        let writing = Promise.resolve();
        const store = {
            data,
            /** Writes a second later, so that a hundred changes are one file. */
            save: () => {
                timer ??= setTimeout(store.now, 1000);
            },
            /** First beside it, then in its place: whoever is interrupted in the middle has the old file or the new one, never half of one. */
            now: () => {
                clearTimeout(timer);
                timer = undefined;
                const text = JSON.stringify(store.data);
                writing = writing
                    .then(() => writeFile(`${file}.new`, text))
                    .then(() => rename(`${file}.new`, file))
                    .catch((error) => console.error(`data/${name}.json could not be written: ${error.message}`));
                return writing;
            },
            close: () => (timer ? store.now() : writing),
        };
        all.set(name, store);
        return store;
    };
    return { open, close: () => Promise.all([...all.values()].map((store) => store.close())) };
}
