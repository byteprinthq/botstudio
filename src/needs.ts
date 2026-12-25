import type { FieldAbout, ModuleAbout, Options } from './api';

const BITS: Record<string, bigint> = {
    ManageChannels: 0n, ManageGuild: 1n, ManagePermissions: 2n, ManageRoles: 3n, KickMembers: 6n, BanMembers: 7n, ModerateMembers: 8n, AssignRoles: 9n, ViewChannel: 20n,
    ReadMessageHistory: 21n, SendMessages: 22n, ManageMessages: 23n, EmbedLinks: 26n, AttachFiles: 27n, MentionRoles: 38n, CreatePolls: 50n,
};

/** Is a field shown? "do:text|message" only then; without a colon: while the other one is filled in. */
export function seen(field: FieldAbout, fields: Record<string, FieldAbout>, all: Options) {
    if (!field.when) return true;
    const [key, wanted] = field.when.split(':');
    const value = all[key!] ?? fields[key!]!.default;
    return wanted === undefined ? !(value === '' || value === false || (Array.isArray(value) && !value.length)) : wanted.split('|').includes(String(value));
}

/** What the parts that are on in this draft need. The same as php/Modules.php; a test compares the two. */
export function needsOf(all: Record<string, ModuleAbout>, given: Record<string, Options>) {
    const intents = new Set<string>();
    const rights = new Set(['ViewChannel', 'SendMessages']);
    for (const [id, about] of Object.entries(all)) {
        const options = given[id];
        if (options?.on !== true) continue;
        const add = (part?: { intents?: string[]; rights?: string[] }) => {
            part?.intents?.forEach((one) => intents.add(one));
            part?.rights?.forEach((one) => rights.add(one));
        };
        add(about);
        const look = (fields: Record<string, FieldAbout>, all: Options) => {
            for (const [key, field] of Object.entries(fields)) {
                const value = all[key] ?? field.default;
                if (value === '' || value === false || (Array.isArray(value) && !value.length) || !seen(field, fields, all)) continue;
                add(field.needs);
                if (field.kind === 'list') for (const row of value as Options[]) look(field.fields!, row);
            }
        };
        look(about.fields, options);
    }
    return { intents: [...intents], rights: [...rights], number: String([...rights].reduce((sum, right) => sum | (1n << (BITS[right] ?? 0n)), 0n)) };
}
