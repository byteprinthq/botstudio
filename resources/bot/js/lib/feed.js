// Reads a feed: RSS or Atom. Only what is needed of it, and a broken one gives fewer entries, not an error.
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const letters = (text) =>
    text.replaceAll(/&(#x?[0-9a-f]{1,6}|[a-z]{2,5});/gi, (whole, name) => {
        if (name[0] !== '#') return NAMED[name.toLowerCase()] ?? whole;
        const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });

/** The inside of a tag as plain text: without CDATA, without HTML. */
const words = (inside = '') => {
    const cdata = inside.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
    const html = cdata ? cdata[1] : letters(inside);
    return letters(html.replaceAll(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replaceAll(/<[^>]*>/g, ' ')).replaceAll(/\s+/g, ' ').trim();
};

const tag = (text, name) => text.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'))?.[1];

const web = (link) => {
    try {
        const url = new URL(link);
        return /^https?:$/.test(url.protocol) && url.href.length <= 512 ? url.href : '';
    } catch {
        return '';
    }
};

/** What stands between <item> and </item>, or <entry> and </entry>. By searching for the end once, so that a broken or hostile feed cannot keep the bot busy. */
function* bodies(xml) {
    const small = xml.toLowerCase();
    for (const name of ['item', 'entry']) {
        for (let at = 0; ; ) {
            const start = small.indexOf(`<${name}`, at);
            const end = start < 0 ? -1 : small.indexOf(`</${name}>`, start);
            if (end < 0) break;
            at = end + name.length + 3;
            // <items> is another tag.
            if (/[\s>]/.test(small[start + name.length + 1])) yield xml.slice(small.indexOf('>', start) + 1, end).slice(0, 20_000);
        }
    }
}

export function entries(xml) {
    const found = [];
    for (const body of bodies(xml)) {
        const links = [...body.matchAll(/<link\b([^>]*)>/gi)].map(([, about]) => about);
        const atom = links.find((about) => /rel=["']alternate["']/i.test(about)) ?? links.find((about) => /href=/i.test(about) && !/rel=/i.test(about));
        const link = web(letters(atom?.match(/href=["']([^"']*)["']/i)?.[1] ?? '') || words(tag(body, 'link')));
        const title = words(tag(body, 'title')).slice(0, 300);
        const id = (words(tag(body, 'guid')) || words(tag(body, 'id')) || link || title).slice(0, 300);
        if (id) found.push({ id, title, link, text: words(tag(body, 'description') ?? tag(body, 'summary') ?? tag(body, 'content')).slice(0, 2000) });
        if (found.length === 100) break;
    }
    return found;
}
