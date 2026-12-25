// Asks a game server how it is doing, in the server's own language: Minecraft Java Edition, or the one of Source games
// (Counter-Strike, Garry's Mod, Rust, ARK, Valheim and many others). No password and no key is needed.
import { createSocket } from 'node:dgram';
import { resolveSrv } from 'node:dns/promises';
import { connect } from 'node:net';

const PATIENCE = 5000;

/** "play.example.com:25565" in two parts; null when it is no address. */
export function address(text, port) {
    const found = String(text).trim().match(/^\[([0-9a-f:]+)\](?::(\d{1,5}))?$|^([\p{L}\p{N}.-]+)(?::(\d{1,5}))?$/iu);
    if (!found) return null;
    const given = found[2] ?? found[4];
    const number = Number(given ?? port);
    return number > 0 && number < 65_536 ? { host: found[1] ?? found[3], port: number, given: given !== undefined } : null;
}

/** { now, most, version, map } or an error when the server does not answer. */
export async function ask({ kind, address: text }) {
    const at = address(text, kind === 'source' ? 27_015 : 25_565);
    if (!at) throw new TypeError(`"${text}" is no address`);
    return kind === 'source' ? source(at) : minecraft(at);
}

const number = (value) => {
    const bytes = [];
    do {
        bytes.push((value & 0x7f) | (value > 0x7f ? 0x80 : 0));
        value >>>= 7;
    } while (value);
    return Buffer.from(bytes);
};
const packet = (...parts) => {
    const body = Buffer.concat(parts);
    return Buffer.concat([number(body.length), body]);
};
/** Reads a number of Minecraft's kind: [value, where it ends], or null while bytes are missing. */
const readNumber = (data, at) => {
    let value = 0;
    for (let shift = 0; shift < 35; shift += 7, at++) {
        if (at >= data.length) return null;
        value |= (data[at] & 0x7f) << shift;
        if (!(data[at] & 0x80)) return [value, at + 1];
    }
    throw new RangeError('not a Minecraft server');
};

async function minecraft({ host, port, given }) {
    if (!given) {
        const [record] = await resolveSrv(`_minecraft._tcp.${host}`).catch(() => []);
        if (record) ({ name: host, port } = record);
    }
    return new Promise((resolve, reject) => {
        const socket = connect({ host, port });
        let data = Buffer.alloc(0);
        const end = (settle, value) => {
            clearTimeout(timer);
            socket.destroy();
            settle(value);
        };
        const timer = setTimeout(() => end(reject, new Error('no answer')), PATIENCE);
        socket.on('error', (error) => end(reject, error));
        socket.on('close', () => end(reject, new Error('closed')));
        socket.on('connect', () => {
            const name = Buffer.from(host);
            const door = Buffer.alloc(2);
            door.writeUInt16BE(port);
            socket.write(Buffer.concat([packet(number(0), number(767), number(name.length), name, door, number(1)), packet(number(0))]));
        });
        socket.on('data', (some) => {
            data = Buffer.concat([data, some]);
            if (data.length > 1_000_000) return end(reject, new RangeError('too long'));
            try {
                const length = readNumber(data, 0);
                if (!length || data.length < length[0] + length[1]) return;
                const text = readNumber(data, readNumber(data, length[1])[1]);
                const all = JSON.parse(data.subarray(text[1], text[1] + text[0]).toString());
                end(resolve, { now: Number(all.players?.online) || 0, most: Number(all.players?.max) || 0, version: String(all.version?.name ?? '').slice(0, 60), map: '' });
            } catch (error) {
                end(reject, error);
            }
        });
    });
}

function source({ host, port }) {
    const question = Buffer.concat([Buffer.from([0xff, 0xff, 0xff, 0xff, 0x54]), Buffer.from('Source Engine Query\0')]);
    return new Promise((resolve, reject) => {
        const socket = createSocket(host.includes(':') ? 'udp6' : 'udp4');
        const end = (settle, value) => {
            clearTimeout(timer);
            socket.close();
            settle(value);
        };
        const timer = setTimeout(() => end(reject, new Error('no answer')), PATIENCE);
        const send = (what) => socket.send(what, port, host, (error) => error && end(reject, error));
        let asked = false;
        socket.on('error', (error) => end(reject, error));
        socket.on('message', (data) => {
            try {
                // It first wants its number back, to be sure who asks.
                if (data[4] === 0x41 && !asked) {
                    asked = true;
                    return send(Buffer.concat([question, data.subarray(5, 9)]));
                }
                if (data[4] !== 0x49) return;
                let at = 6;
                const word = () => {
                    const stop = data.indexOf(0, at);
                    const text = data.toString('utf8', at, stop);
                    at = stop + 1;
                    return text;
                };
                word();
                const map = word();
                word();
                word();
                at += 2;
                const [now, most] = [data[at], data[at + 1]];
                at += 7;
                end(resolve, { now, most, map: map.slice(0, 60), version: word().slice(0, 60) });
            } catch (error) {
                end(reject, error);
            }
        });
        send(question);
    });
}
