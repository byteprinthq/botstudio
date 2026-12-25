// A small web server that speaks like Zrzur, and a bot started as its own program, as a panel does it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { BOT, OWNER, TOKEN, ready, user } from './harness.mjs';

const running = new Set();
/** Whatever happened in a test: nothing stays behind. */
export const tidy = () => {
    for (const child of running) child.kill('SIGKILL');
    for (const server of worlds.splice(0)) {
        server.closeAllConnections();
        server.close();
    }
};
const worlds = [];

/** A gateway: takes the token, sends Ready, and refuses intents like the real one. */
export async function zrzur({ token = TOKEN, refuse = '', broken = () => false, then = [] } = {}) {
    const seen = { signs: 0, closed: 0, calls: [], said: [] };
    const server = createServer((ask, answer) => {
        const say = (status, body) => answer.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
        let body = '';
        ask.on('data', (some) => (body += some)).on('end', () => {
            seen.calls.push({ method: ask.method, path: ask.url, body: body ? JSON.parse(body) : undefined });
            if (broken()) return say(503, { type: 'Away' });
            if (ask.headers['x-bot-token'] !== token) return say(401, { type: 'InvalidSession' });
            if (ask.url === '/users/@me') return say(200, user(BOT, { bot: { owner: OWNER } }));
            answer.writeHead(204).end();
        });
    });
    server.on('upgrade', (ask, socket) => {
        seen.signs += 1;
        socket.on('error', () => {});
        socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(`${ask.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`);
        const frame = (op, body) => socket.write(Buffer.concat([Buffer.from(body.length < 126 ? [0x80 | op, body.length] : [0x80 | op, 126, body.length >> 8, body.length & 255]), body]));
        socket.on('data', (data) => {
            if ((data[0] & 15) === 8) {
                seen.closed += 1;
                return socket.end();
            }
            const long = (data[1] & 127) === 126 ? 2 : 0;
            const mask = data.subarray(2 + long, 6 + long);
            seen.said.push(Buffer.from(data.subarray(6 + long).map((byte, at) => byte ^ mask[at % 4])).toString());
        });
        if (refuse && seen.signs === 1) {
            frame(8, Buffer.concat([Buffer.from([4014 >> 8, 4014 & 255]), Buffer.from(refuse)]));
            return;
        }
        frame(1, Buffer.from(JSON.stringify({ type: 'Authenticated' })));
        frame(1, Buffer.from(JSON.stringify(ready())));
        for (const one of then) frame(1, Buffer.from(JSON.stringify(one)));
    });
    worlds.push(server);
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    return { seen, server, env: { ZRZUR_API_URL: `http://127.0.0.1:${server.address().port}`, ZRZUR_WS_URL: `ws://127.0.0.1:${server.address().port}` } };
}
export function program(place, env, what = [process.execPath, 'index.js']) {
    const child = spawn(what[0], what.slice(1), { cwd: place, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...env } });
    running.add(child);
    child.on('exit', () => running.delete(child));
    const run = { child, text: '' };
    for (const from of [child.stdout, child.stderr]) from.on('data', (some) => (run.text += some));
    run.end = new Promise((done) => child.on('exit', (code) => done(code)));
    run.says = async (what) => {
        for (let at = 0; at < 200 && !what.test(run.text); at++) await new Promise((done) => setTimeout(done, 50));
        assert.match(run.text, what);
    };
    return run;
}
