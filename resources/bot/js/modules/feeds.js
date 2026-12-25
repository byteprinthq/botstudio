// News from websites: whenever a feed (RSS or Atom) has something new, the bot posts it.
import { EmbedBuilder } from '@zrzur/sdk/bot';
import { entries } from '../lib/feed.js';
import { cut, plain, put } from '../lib/text.js';
import { known } from '../lib/trouble.js';

const LARGEST = 2_000_000;
const KEPT = 300;

/** The text behind an address, at most 2 MB of it. */
async function bring(url) {
    const answer = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.5' } });
    if (!answer.ok) throw new Error(`answers ${answer.status}`);
    const parts = [];
    let size = 0;
    for await (const part of answer.body) {
        size += part.length;
        if (size > LARGEST) throw new Error('is larger than 2 MB');
        parts.push(part);
    }
    return Buffer.concat(parts).toString();
}

export default {
    // feeds: [{ url: 'https://example.com/feed.xml', room: '01J...', text: 'New: {title}' }]
    defaults: { feeds: [], minutes: 15 },
    needs: () => ({ rights: ['ViewChannel', 'SendMessages', 'EmbedLinks'] }),
    start(bot, options) {
        const feeds = options.feeds.filter((one) => /^https?:\/\//i.test(one?.url) && one.room).slice(0, 25);
        const store = bot.store('feeds');
        const ill = new Set();

        const look = async () => {
            for (const feed of feeds) {
                const room = bot.room(feed.room);
                if (!room) continue;
                let all;
                try {
                    all = entries(await bring(feed.url));
                    ill.delete(feed.url);
                } catch (error) {
                    // Said once, not every quarter of an hour.
                    if (!ill.has(feed.url)) bot.trouble(known('site', `${feed.url} ${error.message}`));
                    ill.add(feed.url);
                    continue;
                }
                const key = `${feed.room} ${feed.url}`;
                const seen = store.data[key];
                const fresh = seen ? all.filter((one) => !seen.includes(one.id)) : [];
                // The first look only learns what is there, so that nobody gets fifty old posts at once.
                store.data[key] = [...new Set([...all.map((one) => one.id), ...(seen ?? [])])].slice(0, KEPT);
                store.save();
                for (const one of fresh.slice(0, 5).reverse()) {
                    const card = new EmbedBuilder().setTitle(cut(one.title || one.link, 100)).setDescription(cut(one.text, 300) || null);
                    if (one.link) card.setURL(one.link);
                    await room.send({ ...(feed.text ? { content: cut(put(feed.text, { title: plain(one.title) }), 2000) } : {}), embeds: [card] });
                }
            }
        };
        bot.client.once('clientReady', () => look().catch(bot.trouble));
        bot.every(Math.max(5, options.minutes) * 60, look);
    },
};
