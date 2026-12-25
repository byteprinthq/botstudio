// The page for the owner of the panel, in a browser: PANEL_URL, PANEL_USER (an administrator), PANEL_PASSWORD, OTHER_USER (nobody special, same password),
// DEVTOOLS or CHROME as in browser.mjs. It only looks and presses nothing that changes the panel.
import { browser, wait } from './chrome.mjs';

const PANEL = process.env.PANEL_URL ?? 'http://localhost:58230';
const { send, run, go, signIn, close, errors } = await browser();
let asked = 0, wrong = 0;
const is = (what, right, more = '') => {
    asked++;
    if (!right) (wrong++, console.log(`WRONG ${what} ${more}`));
};
const size = (width, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile });
const text = () => run('document.body.innerText');
const inMenu = `!!document.querySelector('a[href="/panel/botstudio"]')`;

await size(1360);
await signIn(PANEL);
await go(`${PANEL}/panel/botstudio`);
for (let i = 0; i < 40 && !(await run(`!!document.querySelector('.botsx-limits')`)); i++) await wait(400);
is('the limits', await run(`document.querySelectorAll('.botsx-limits tbody tr').length === 2`), (await text()).slice(0, 300));
is('in the menu', await run(inMenu));
const links = await run(`[...document.querySelectorAll('.botsx-page a.botsx-anchor, .botsx-anchor')].map((a) => a.href)`);
is('it has links', links.length > 0);
await size(390, true);
is('fits a phone', await run('document.documentElement.scrollWidth <= innerWidth'));
await size(1360);
for (const link of new Set(links)) {
    await go(link);
    is(`${link} leads somewhere`, !/\b404\b|could not be displayed/.test(await text()));
}
if (process.env.OTHER_USER) {
    // The page before may still be asking, and an answer that comes late would bring the administrator back.
    await send('Page.navigate', { url: 'about:blank' });
    await wait(1500);
    await send('Network.clearBrowserCookies');
    await signIn(PANEL, process.env.OTHER_USER);
    is('somebody else is signed in', (await run(`fetch('/api/client/account', { headers: { Accept: 'application/json' } }).then((r) => r.text())`)).includes(process.env.OTHER_USER));
    await go(`${PANEL}/panel/botstudio`);
    is('not in the menu of others', !(await run(inMenu)));
    is('no page for others', !(await run(`!!document.querySelector('.botsx-limits')`)));
    is('no answer for others', (await run(`fetch('/api/admin/extensions/botstudio/eggs', { headers: { Accept: 'application/json' } }).then((r) => r.status)`)) === 403);
}
is('nothing thrown', !errors.length, errors.join('\n'));
console.log(`${asked} asked, ${wrong} wrong`);
await close(wrong ? 1 : 0);
