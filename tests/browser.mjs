// The page as a person uses it, from nothing to a bot that is online, on the servers tests/panel.sh leaves with KEEP=1 SEED_ONLY=1.
// PANEL_PASSWORD=... (what BOTSX_PW was) SERVER=<short id> DEVTOOLS=http://127.0.0.1:9300 [SHOTS=folder] node tests/browser.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { browser, wait } from './chrome.mjs';

const { PANEL = 'http://localhost:58230', SERVER, SHOTS } = process.env;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const { send, run, go, settle, signIn, close, errors } = await browser();
let asked = 0;
let wrong = 0;
const is = (what, right, more = '') => {
    asked++;
    if (!right) {
        wrong++;
        console.log(`WRONG ${what} ${more}`);
    }
};
const size = (width, height, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: Number(process.env.SCALE ?? 1), mobile });
const shot = async (name) => {
    const picture = await settle();
    if (SHOTS) writeFileSync(join(SHOTS, `${name}.png`), picture);
};
const until = async (what, expression, seconds = 30) => {
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(400)) if (await run(expression).catch(() => false)) return is(what, true), true;
    is(`${what} in ${seconds} s`, false, await run(`document.querySelector('[role=dialog]')?.innerText ?? document.querySelector('.botsx-page')?.innerText ?? document.body.innerText`).then((text) => text.slice(0, 500)));
    return false;
};
const click = async (text, where = 'document') => {
    const at = await run(`(()=>{const e=[...(${where}).querySelectorAll('button,a,[role=switch],[role=tab],[role=option],label')].find(e=>((e.getAttribute('aria-label')||e.innerText)||'').trim()===${JSON.stringify(text)}&&e.getBoundingClientRect().width);
        if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    if (!at) return is(`there is "${text}"`, false);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...at, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
    await wait(500);
};
const box = `document.querySelector('[role=dialog]')`;
const type = async (text, field = `${box}.querySelector('input:not([type=file]):not([type=radio])')`) => {
    await run(`(()=>{const e=${field};e.focus();e.select?.()})()`);
    await send('Input.insertText', { text });
    await wait(200);
};
const says = (text) => `document.body.innerText.includes(${JSON.stringify(text)})`;
const wide = () => run('document.documentElement.scrollWidth <= innerWidth + 1');
const token = (how) => `zrzur_bot_01J00000000000000000000000.${'aB3x'.repeat(8)}_${how}`;

await size(1360, 900);
await signIn(PANEL, 'botsxowner');
await go(`${PANEL}/server/${SERVER}/botstudio`);
await until('the page', says('No bot yet'));
is('a menu entry', await run(`[...document.querySelectorAll('nav a, aside a, a')].some(a=>a.innerText.trim()==='Bot')`));
await shot('01-empty');

await click('Set up the bot');
await until('the card', `!!${box}`);
await shot('02-portal');
await click('No, I need a new one', box);
await shot('03-new');
await click('Next', box);
await type('hello');
await click('Check and save', box);
await until('a wrong shape', says('It begins with zrzur_bot_'));
await type(token('wrong'));
await click('Check and save', box);
await until('a wrong token', says('Zrzur does not know this token'));
await shot('04-wrong-token');
await type(token('good'));
await click('Check and save', box);
await until('the profile', says('How should it look?'));
is('the token is out of the page', !(await run(`document.documentElement.outerHTML.includes('aB3xaB3x')`)));
await type('Mia');
await shot('05-profile');
await click('Save and go on', box);
await until('the invite', says('Which server should it join?'));
is('the link asks for no more than needed', await run(says('/bot/01KG0000000000000000000001?permissions=5242880')));
await shot('06-invite');
await click('Next', box);
await shot('07-start');
await click('Start the bot', box);
await until('online', says('Your bot is online'), 120);
await shot('08-online');
await click('Done', box);
await until('its server', says('Zrzur HQ'), 40);
await shot('09-overview');

await click('Modules');
await shot('10-modules');
await click('Welcome', `document.querySelector('.botsx-list')`);
await until('a bar to save', says('There are changes that are not saved.'));
is('says that more rights are needed or not', await run(`!!document.querySelector('.botsx-savebar')`));
await run(`[...document.querySelectorAll('.botsx-row')].find(e=>e.innerText.startsWith('Welcome')).querySelector('button').click()`);
await wait(500);
await shot('11-welcome');
await click('Save');
await until('saved', says('Saved.'));
await until('nothing left to save', `!document.querySelector('.botsx-savebar')`);
await click('All modules');
await run(`[...document.querySelectorAll('.botsx-row')].find(e=>e.innerText.startsWith('Roles by buttons')).querySelector('button').click()`);
await wait(500);
await click('Add a panel');
await click('Add a role');
await shot('12-roles');
await click('Roles by buttons');
await click('Save');
await until('what is missing, in words', says('Something is still missing: Roles by buttons'));
await shot('13-missing');
await run(`[...document.querySelectorAll('.botsx-entry .botsx-field input')].slice(0, 1).forEach(e=>e.focus())`);
await send('Input.insertText', { text: 'Colours' });
await click('Discard');
await until('discarded', `!document.querySelector('.botsx-savebar')`);

// A message with a button, the preview, and the same in the play area
await click('Messages');
await click('New message');
await type('Rules');
await shot('14-new-message');
await click('Create', box);
await until('the editor', says('Preview'));
await type('# Welcome\nBe **kind** to {user} <img src=x onerror=alert(1)>', `document.querySelector('.botsx-box textarea')`);
await click('Add a card');
await type('Rules', `document.querySelector('.botsx-entry input')`);
await click('Add a button');
await run(`[...document.querySelectorAll('.botsx-entry')].at(-1).querySelector('input').focus()`);
await send('Input.insertText', { text: 'More' });
await wait(300);
is('the preview shows marks, not HTML', await run(`(()=>{const e=document.querySelector('.botsx-say');return !!e.querySelector('.botsx-say-head')&&!e.querySelector('img')&&e.innerText.includes('<img src=x')&&e.innerText.includes('@Lina')&&e.innerText.includes('More')})()`));
await shot('15-message');
await size(390, 844, true);
is('the builder fits a phone', await wide());
await shot('16-message-phone');
is('the bar to save is not covered on a phone', await run(`(()=>{const e=[...document.querySelectorAll('.botsx-savebar button')].at(-1),r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()`));
await size(1360, 900);
await click('Discard');
await click('Commands');
await until('the commands', says('Zrzur knows all commands of the bot.'));
await shot('17-commands');
await click('New command');
await type('Hug Me');
await run(`${box}.querySelectorAll('input')[1].focus()`);
await send('Input.insertText', { text: 'Hug somebody' });
await wait(200);
await click('Create', box);
await until('its name is small', says('/hug-me'));
await run(`document.querySelector('.botsx-box textarea').focus()`);
await send('Input.insertText', { text: '{name} hugs everybody' });
await wait(300);
await shot('18-command');
await click('Save and restart');
await until('saved with a restart', says('The bot is restarting.'));
await wait(8000);
await click('Try it');
await until('the bot is back', `!!([...document.querySelectorAll('button')].find(e=>e.innerText.trim()==='Begin'))`);
await click('Begin');
await until('the play area', says('Somebody joins'), 40);
await click('Run');
await until('the bot answers here', says('You hugs everybody'), 20);
await shot('19-play');
is('the play area fits', await wide());
await click('Data');
await until('data', says('commands.json'));
await shot('19b-data');
await click('Modules');
await size(390, 844, true);
await click('All modules');
await shot('20-phone-modules');
is('fits a phone', await wide());
await click('Overview');
await shot('21-phone-overview');
is('the overview too', await wide());

await size(1360, 900);

// In Arabic, as a helper of the server reads it.
{
    await send('Network.clearBrowserCookies');
    await signIn(PANEL, 'botsxhelper');
    await go(`${PANEL}/server/${SERVER}/botstudio`);
    await until('Arabic', says('نظرة عامة'));
    await shot('30-arabic');
    await click('الوحدات');
    await shot('31-arabic-modules');
    await size(390, 844, true);
    await shot('32-arabic-phone');
    is('fits a phone in Arabic', await wide());
}
is('nothing thrown', !errors.length, errors.join('\n'));
console.log(`${asked} asked, ${wrong} wrong`);
await close(wrong ? 1 : 0);
