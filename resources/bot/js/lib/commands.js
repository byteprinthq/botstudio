// Tells Zrzur which commands the bot has. Once, and again only when they have changed.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { toCommandJSON } from '@zrzur/sdk/bot';

/** Every command of every module, as Zrzur wants it. The first of two with the same name counts. */
export function collect(bot) {
    const found = new Map();
    for (const module of bot.modules) {
        for (const command of module.commands(module.options, bot.words)) {
            const json = toCommandJSON(command);
            const key = `${json.type ?? 'ChatInput'}:${json.name}`;
            if (found.has(key)) console.error(`Two parts have a command called ${json.name}. The one of ${found.get(key).from} counts, not the one of ${module.id}.`);
            else found.set(key, { from: module.id, json });
        }
    }
    return [...found.values()];
}

export async function publish(bot, folder) {
    const commands = collect(bot);
    const list = commands.map((one) => one.json);
    const mark = createHash('sha256').update(JSON.stringify([bot.client.user.id, list])).digest('hex');
    const file = join(folder, 'data', 'commands.json');
    const before = await readFile(file, 'utf8').then(JSON.parse).catch(() => null);
    let published = false;
    let sent = before?.sent ?? null;
    if (bot.settings.publish && sent !== mark) {
        try {
            await bot.client.application.commands.set(list);
            sent = mark;
            published = true;
        } catch (error) {
            // The bot works all the same, with the commands Zrzur knows from before.
            bot.trouble(error);
        }
    }
    // The page "Bot" compares this with what Zrzur has.
    await mkdir(join(folder, 'data'), { recursive: true });
    await writeFile(file, JSON.stringify({ at: bot.now(), sent, mark, commands }));
    return { published, commands: list.length };
}
