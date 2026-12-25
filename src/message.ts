// @ts-expect-error The file of the bot itself, in plain JavaScript: what is drawn here is what the bot sends.
import { compose as composed, fillIn as filled } from '../resources/bot/js/lib/message.js';
import type { Options } from './api';

export interface Part {
    type: string;
    content?: string;
    text?: string[];
    thumbnail?: { url?: string };
    items?: { url?: string }[];
    components?: Part[];
    accent?: string;
    label?: string;
    emoji?: string;
    style?: string;
    url?: string;
    custom_id?: string;
    placeholder?: string;
    disabled?: boolean;
    options?: { label: string; description?: string; emoji?: string; value: string }[];
    component?: Part & { style?: string; required?: boolean; max_length?: number };
    button?: Part;
}
export interface Embed {
    title?: string;
    url?: string;
    description?: string;
    colour?: string;
    author?: { name: string };
    fields?: { name: string; value: string; inline?: boolean }[];
    thumbnail_url?: string;
    image_url?: string;
    footer?: { text: string };
}
export interface Body {
    content?: string | null;
    embeds?: Embed[] | null;
    components?: Part[] | null;
}
export const compose = composed as (message: Options) => Body;
export const fillIn = filled as (body: Body, write: (text: string) => string) => Body;

const quoted = (value: unknown) => JSON.stringify(value, null, 4).replace(/^(\s*)"([A-Za-z_]\w*)":/gm, '$1$2:').replaceAll("'", "\\'").replace(/"((?:[^"\\]|\\.)*)"/g, (_, text: string) => `'${text.replaceAll('\\"', '"')}'`);

/** A file for commands/ that answers with this message. */
export function codeOf(message: Options, name: string) {
    const word = String(name).toLowerCase().replaceAll(/[^\p{L}\p{N}_-]+/gu, '-').replaceAll(/^-+|-+$/g, '').slice(0, 32) || 'message';
    return `const message = ${quoted(compose(message))};

export default {
    commands: () => [{ name: ${quoted(word)}, description: ${quoted(String(name).slice(0, 100))} }],
    start(bot) {
        bot.command(${quoted(word)}, (i) => i.reply(message));
    },
};
`;
}
