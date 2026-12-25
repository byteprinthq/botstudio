// Which parts the bot has. A module is a file in modules/ that is switched on in settings.json; every file in commands/ is always on.
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fill } from './settings.js';

const PRIVILEGED = ['MessageContent', 'GuildMembers', 'GuildPresences'];

const files = async (folder) => {
    try {
        return (await readdir(folder)).filter((name) => name.endsWith('.js')).sort();
    } catch {
        return [];
    }
};

async function bring(folder, name) {
    const module = (await import(pathToFileURL(join(folder, name)).href)).default;
    if (typeof module?.start !== 'function') throw new TypeError(`${name} does not export a module with start()`);
    return { id: name.slice(0, -3), defaults: {}, needs: () => ({}), commands: () => [], ...module };
}

export async function loadModules(folder, settings, without) {
    const modules = [];
    const asleep = [];
    const add = (module, given) => {
        const options = fill(module.defaults, given);
        const needs = { intents: [], rights: [], ...module.needs(options) };
        const missing = needs.intents.filter((one) => without.includes(one) && PRIVILEGED.includes(one));
        if (missing.length) asleep.push({ id: module.id, intents: missing });
        else modules.push({ ...module, options, needs });
    };
    for (const name of await files(join(folder, 'modules'))) {
        const given = settings.modules[name.slice(0, -3)];
        if (given?.on === true) add(await bring(join(folder, 'modules'), name), given);
    }
    for (const name of await files(join(folder, 'commands'))) {
        try {
            add(await bring(join(folder, 'commands'), name), {});
        } catch (error) {
            // Somebody is working on it. The rest of the bot goes on.
            console.error(`commands/${name} was left out: ${error.message}`);
        }
    }
    return { modules, asleep };
}
