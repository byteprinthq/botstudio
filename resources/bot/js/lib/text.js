// Small helpers for text.
import { escapeMarkdown } from '@zrzur/sdk/bot';

/** A name or text of somebody, without pinging anybody and without changing the look of the message. */
export const plain = (text) => escapeMarkdown(String(text)).replaceAll('@', '@\u200b').replaceAll('<', '<\u200b');

/** Cut to a length, by whole characters, with three dots when something was left out. */
export const cut = (text, most) => {
    const all = [...String(text)];
    return all.length <= most ? all.join('') : `${all.slice(0, most - 3).join('')}...`;
};

/** "Hello {user}" with the values put in. What is not known stays as it was written. */
export const put = (text, values) => String(text).replaceAll(/\{(\w+)\}/g, (whole, name) => (Object.hasOwn(values, name) ? String(values[name]) : whole));

const UNITS = { s: 1, m: 60, h: 3600, d: 86_400, w: 604_800, ث: 1, د: 60, س: 3600, ي: 86_400, أ: 604_800 };

/** "2h 30m", "3d", "1w" as seconds; null when it is no time. Arabic figures and the letters ث د س ي أ work too. */
export function seconds(text) {
    const flat = String(text)
        .toLowerCase()
        .replaceAll(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
        .replaceAll(/\s+/g, '');
    if (!/^(\d{1,6}[smhdwثدسيأ])+$/.test(flat)) return null;
    let sum = 0;
    for (const [, number, unit] of flat.matchAll(/(\d+)(\D)/g)) sum += Number(number) * UNITS[unit];
    return sum > 0 ? sum : null;
}

/** A colour from the settings, or none. */
export const colour = (text) => (/^#[0-9a-f]{6}$/i.test(text) ? text : null);
