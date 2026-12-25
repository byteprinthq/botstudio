// A pretended Zrzur for tests/panel.sh, in a container of its own. What the token ends with says how it answers.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const { user, ready } = JSON.parse(readFileSync(new URL('ready.json', import.meta.url)));
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
let me = structuredClone(user);
const calls = [];
let commands = [];
const server = createServer((ask, answer) => {
    const parts = [];
    ask.on('data', (some) => parts.push(some)).on('end', () => {
        const body = Buffer.concat(parts);
        const say = (status, what, more = {}) => answer.writeHead(status, { 'content-type': 'application/json', ...more }).end(JSON.stringify(what));
        if (ask.url === '/calls') return say(200, calls.splice(0));
        calls.push({ method: ask.method, path: ask.url, signed: !!ask.headers['x-bot-token'], size: body.length, body: ask.headers['content-type']?.includes('json') ? body.toString() : '' });
        if (ask.url === '/') return say(200, { features: { autumn: { url: `http://${ask.headers.host}/files` } } });
        if (ask.method === 'GET' && ask.url.startsWith('/files/avatars/')) return answer.writeHead(200, { 'content-type': 'image/png' }).end(ask.url.endsWith('evil') ? '<svg onload=alert(1)>' : PICTURE);
        const token = ask.headers['x-bot-token'] ?? '';
        const how = /_(\w+)$/.exec(token)?.[1];
        // An unkind server that repeats what it was sent.
        if (how === 'odd') return answer.writeHead(200).end(`<html>${token}`);
        if (how === 'busy') return say(429, { retry_after: 9000, token });
        if (how === 'away') return say(503, { type: 'Away', token });
        if (how === 'moved') return say(302, {}, { location: 'http://127.0.0.1/' });
        if (how === 'person') return say(200, { ...me, bot: undefined });
        if (how !== 'good') return say(401, { type: 'InvalidSession', token });
        if (ask.method === 'POST' && ask.url === '/files/avatars') return say(200, { id: 'newpicture' });
        if (ask.method === 'PATCH' && ask.url === '/users/@me') {
            const change = JSON.parse(body);
            if (change.display_name === 'Forbidden') return say(400, { type: 'ProfileTextFiltered' });
            if (change.display_name) me.display_name = change.display_name;
            if (change.avatar) me.avatar = { _id: change.avatar };
            return say(200, me);
        }
        if (ask.url === '/users/@me') return say(200, me);
        if (/^\/applications\/\w+\/commands$/.test(ask.url)) {
            // Like the real one: an empty list where names belong is refused.
            if (ask.method === 'PUT' && /"\w+_localizations":\[/.test(body)) return say(422, { type: 'Unprocessable', error: `Not valid ${token}` });
            if (ask.method === 'PUT') commands = JSON.parse(body).map((one, at) => ({ _id: `C${at}`, application_id: me._id, version: '1', type: 'ChatInput', ...one }));
            return say(200, commands);
        }
        answer.writeHead(204).end();
    });
});
server.on('upgrade', (ask, socket) => {
    const frame = (op, body) => {
        const head = body.length < 126 ? [0x80 | op, body.length] : body.length < 65536 ? [0x80 | op, 126, body.length >> 8, body.length & 255] : [0x80 | op, 127, 0, 0, 0, 0, body.length >>> 24, (body.length >> 16) & 255, (body.length >> 8) & 255, body.length & 255];
        socket.write(Buffer.concat([Buffer.from(head), body]));
    };
    socket.on('error', () => {}).on('data', (data) => (data[0] & 15) === 8 && socket.end());
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(`${ask.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`);
    for (const one of [{ type: 'Authenticated' }, ready]) frame(1, Buffer.from(JSON.stringify(one)));
});
server.listen(8080);
process.on('SIGTERM', () => process.exit());
