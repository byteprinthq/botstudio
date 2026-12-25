// One headless Chrome over its own protocol, without libraries. CHROME says where it is; the profile goes into TEMP_DIR.
// DEVTOOLS (http://127.0.0.1:9300) uses a browser that runs already, also on another machine: a window of its own there, with its own cookies.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const connect = async (url) => {
    const ws = new WebSocket(url);
    await new Promise((done, fail) => ((ws.onopen = done), (ws.onerror = () => fail(new Error(`No browser at ${url}`)))));
    return ws;
};
/** A window in a browser that runs already. */
async function borrowed(base) {
    const version = await (await fetch(`${base}/json/version`)).json();
    const ws = await connect(version.webSocketDebuggerUrl.replace(/^ws:\/\/[^/]+/, base.replace('http', 'ws')));
    let count = 0;
    const ask = (method, params = {}) => new Promise((done, fail) => {
        const id = ++count;
        ws.addEventListener('message', function hear({ data }) {
            const message = JSON.parse(data);
            if (message.id !== id) return;
            ws.removeEventListener('message', hear);
            if (message.error) fail(new Error(message.error.message)); else done(message.result);
        });
        ws.send(JSON.stringify({ id, method, params }));
    });
    const { browserContextId } = await ask('Target.createBrowserContext');
    const { targetId } = await ask('Target.createTarget', { url: 'about:blank', browserContextId });
    return { url: `${base.replace('http', 'ws')}/devtools/page/${targetId}`, end: () => ask('Target.disposeBrowserContext', { browserContextId }) };
}
async function started() {
    const profile = mkdtempSync(join(process.env.TEMP_DIR ?? tmpdir(), 'chrome-'));
    const chrome = spawn(process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--lang=en', '--hide-scrollbars', '--disable-gpu', 'about:blank'], { stdio: 'ignore' });
    const file = join(profile, 'DevToolsActivePort');
    for (let i = 0; !existsSync(file) && i < 120; i++) await wait(250);
    await wait(300);
    const tab = await (await fetch(`http://127.0.0.1:${readFileSync(file, 'utf8').split('\n')[0]}/json/new?about:blank`, { method: 'PUT' })).json();
    return { url: tab.webSocketDebuggerUrl, chrome };
}

export async function browser() {
    const place = process.env.DEVTOOLS ? await borrowed(process.env.DEVTOOLS) : await started();
    const ws = await connect(place.url);
    let count = 0;
    const open = new Map(), errors = [], heard = new Map();
    /** Hears what the browser says about its page, such as "Network.responseReceived". */
    const on = (method, listener) => heard.set(method, listener);
    ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.id) return open.get(message.id)?.(message), open.delete(message.id);
        heard.get(message.method)?.(message.params);
        if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description?.slice(0, 160) ?? message.params.exceptionDetails.text);
    };
    // Headless Chrome now and then never answers, above all for a picture: nothing here waits for ever.
    const send = (method, params = {}, limit = 30000) => new Promise((done, fail) => {
        const id = ++count;
        const late = setTimeout(() => (open.delete(id), fail(new Error(`${method}: no answer in ${limit / 1000} s`))), limit);
        open.set(id, (message) => (clearTimeout(late), message.error ? fail(new Error(`${method}: ${message.error.message}`)) : done(message.result)));
        ws.send(JSON.stringify({ id, method, params }));
    });
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    const run = async (expression) => {
        const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value;
    };
    const shot = async () => {
        for (let again = 0; ; again++) {
            try {
                return Buffer.from((await send('Page.captureScreenshot', { format: 'png' }, 12000)).data, 'base64');
            } catch (cause) {
                if (again === 3) throw cause;
                await send('Page.bringToFront').catch(() => {});
            }
        }
    };
    /** Waits until the page stands still: the same picture three times in a row. */
    const settle = async () => {
        let last, same = 0, picture;
        for (let i = 0; i < 60 && same < 2; i++) {
            await wait(500);
            await run(`document.getAnimations().forEach((a) => { try { a.finish(); } catch { a.cancel(); } })`);
            picture = await shot();
            same = last && picture.equals(last) ? same + 1 : 0;
            last = picture;
        }
        return picture;
    };
    const go = async (url) => {
        await send('Page.navigate', { url: 'about:blank' });
        await send('Page.navigate', { url });
        for (let i = 0; i < 80; i++) {
            await wait(400);
            if (await run(`document.readyState === 'complete' && (document.getElementById('app')?.innerText.length ?? 0) > 10`).catch(() => false)) break;
        }
        await run(`document.fonts.ready.then(() => Promise.all([...document.images].map((i) => i.decode().catch(() => 0)))).then(() => 1)`);
        return settle();
    };
    /** Signs in with the test account of a test panel. */
    const signIn = async (base, user = process.env.PANEL_USER ?? 'admin') => {
        await send('Page.navigate', { url: `${base}/auth/login` });
        await wait(2500);
        const status = await run(`fetch('/sanctum/csrf-cookie').then(() => fetch('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-XSRF-TOKEN': decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) ?? [])[1] ?? '') }, body: ${JSON.stringify(JSON.stringify({ user, password: process.env.PANEL_PASSWORD }))} })).then((r) => r.status)`);
        if (status !== 200) throw new Error(`Sign in as ${user}: ${status}`);
    };
    /** Ends this window. A borrowed browser goes on for the others in it. */
    const leave = async () => {
        await (place.end ? place.end() : send('Browser.close')).catch(() => {});
        ws.close();
        place.chrome?.kill();
    };
    const close = async (code) => {
        await leave();
        process.exit(code);
    };
    return { send, run, on, go, shot, settle, signIn, leave, close, errors };
}
