// A pretended Zrzur in one file for tests/eggs.sh: signs any bot in and says what it sees.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

const BOT = '01KG0000000000000000000001';
const user = { _id: BOT, username: 'eggbot', discriminator: '0001', relationship: 'User', online: true, bot: { owner: '01KG0000000000000000000002' } };
const server = createServer((ask, answer) => {
    ask.resume().on('end', () => {
        console.log(ask.method, ask.url);
        if (ask.url === '/users/@me') answer.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(user));
        else answer.writeHead(204).end();
    });
});
server.on('upgrade', (ask, socket) => {
    socket.on('error', () => {}).on('data', (data) => (data[0] & 15) === 8 && (console.log('goodbye'), socket.end()));
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(`${ask.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`);
    for (const one of [{ type: 'Authenticated' }, { type: 'Ready', users: [user], servers: [], channels: [], members: [], emojis: [], voice_states: [] }]) {
        const body = Buffer.from(JSON.stringify(one));
        socket.write(Buffer.concat([Buffer.from(body.length < 126 ? [0x81, body.length] : [0x81, 126, body.length >> 8, body.length & 255]), body]));
    }
});
server.listen(8080);
process.on('SIGTERM', () => process.exit());
