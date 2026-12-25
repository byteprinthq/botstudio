// From the tests of @zrzur/sdk (MIT, Copyright (c) 2026 Zrzur contributors). Only the two paths at the top are other ones.
// A fake Zrzur for tests: an HTTP API checked against the server's OpenAPI
// document (every request must hit a documented route with documented body
// fields) and a gateway the test pushes packets into.
import { readFileSync } from "node:fs";

import { Client } from "@zrzur/sdk/bot";

const doc = JSON.parse(readFileSync(new URL(`file:///${process.env.ZRZUR_API_DOC}`)));
const schemas = doc.components.schemas;

/** Documented routes as [method, regexp, template] */
const ROUTES = Object.entries(doc.paths).flatMap(([template, ops]) =>
  Object.keys(ops).map((method) => [
    method.toUpperCase(),
    new RegExp("^" + template.replace(/\{[^}]+\}/g, "[^/]+") + "$"),
    template,
    ops[method],
  ]),
);

function deref(schema) {
  return schema?.$ref ? schemas[schema.$ref.split("/").pop()] : schema;
}

/** Every top-level property a request body may have */
function bodyProperties(op) {
  const schema = deref(op.requestBody?.content?.["application/json"]?.schema);
  if (!schema) return null;
  const names = new Set();
  const visit = (s) => {
    s = deref(s);
    if (!s) return;
    for (const key of Object.keys(s.properties ?? {})) names.add(key);
    for (const part of [...(s.anyOf ?? []), ...(s.oneOf ?? []), ...(s.allOf ?? [])]) visit(part);
    if (s.type === "array") names.add("*array*");
  };
  visit(schema);
  return names;
}

export const CDN = "http://cdn.test";
export const API = "http://api.test";

/**
 * A fetch that answers with `routes` ("METHOD /path/with/ids": body or
 * function) and throws when the SDK calls something the API doesn't have
 */
export function fakeApi(routes = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const method = (init.method ?? "GET").toUpperCase();
    let body;
    if (typeof init.body === "string") body = JSON.parse(init.body);
    else if (init.body) body = init.body;
    const call = { method, path: u.pathname, query: Object.fromEntries(u.searchParams), body, headers: init.headers ?? {} };
    calls.push(call);
    if (u.origin === CDN) return Response.json({ id: `FILE${calls.length}` });
    const route = ROUTES.find(([m, re]) => m === method && re.test(u.pathname));
    if (!route) throw new Error(`Not a Zrzur route: ${method} ${u.pathname}`);
    const allowed = bodyProperties(route[3]);
    if (body && typeof body === "object" && !Array.isArray(body) && allowed) {
      for (const key of Object.keys(body))
        if (!allowed.has(key)) throw new Error(`${method} ${route[2]} takes no field "${key}"`);
    }
    const key = `${method} ${u.pathname}`;
    let answer = routes[key] ?? routes[`${method} ${route[2]}`];
    if (typeof answer === "function") answer = await answer(call);
    if (answer === undefined) {
      if (method === "GET" && u.pathname === "/") answer = { features: { autumn: { url: CDN } } };
      else return new Response(null, { status: 204 });
    }
    if (answer instanceof Response) return answer;
    return Response.json(answer);
  };
  fetch.calls = calls;
  return fetch;
}

/** WebSocket double */
export class FakeSocket {
  static last;
  listeners = {};
  sent = [];
  constructor(url) {
    this.url = url;
    FakeSocket.last = this;
    queueMicrotask(() => this.emit("open", {}));
  }
  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
  }
  emit(type, event) {
    for (const fn of this.listeners[type] ?? []) fn(event);
  }
  push(packet) {
    this.emit("message", { data: JSON.stringify(packet) });
  }
  send(data) {
    this.sent.push(JSON.parse(data));
  }
  close() {}
}

/** ULIDs for tests: `id(1)`, `id(2)`… (all in 2026) */
export const id = (n) => `01KG000000000000000000${String(n).padStart(4, "0")}`;

export const BOT = id(1);
export const OWNER = id(2);
export const SAMI = id(3);
export const SERVER = id(10);
export const GENERAL = id(11);
export const VOICE = id(12);
export const FORUM = id(13);
export const THREAD = id(14);
export const CATEGORY = id(15);
export const MOD_ROLE = id(20);
export const MEMBER_ROLE = id(21);
export const DM = id(30);

export function user(n, extra = {}) {
  return { _id: n, username: `user${n.slice(-2)}`, discriminator: "0001", relationship: "None", online: true, ...extra };
}

export function member(userId, extra = {}) {
  return { _id: { server: SERVER, user: userId }, joined_at: "2026-01-01T00:00:00Z", roles: [], ...extra };
}

/** A server with a category, a text, a voice and a forum channel, two roles */
export function readyPacket() {
  return {
    type: "Ready",
    users: [user(BOT, { bot: { owner: OWNER } }), user(OWNER), user(SAMI, { display_name: "Sami" })],
    servers: [
      {
        _id: SERVER,
        owner: OWNER,
        name: "Zrzur HQ",
        channels: [GENERAL, VOICE, FORUM],
        categories: [{ id: CATEGORY, title: "Main", channels: [GENERAL, VOICE] }],
        roles: {
          [MOD_ROLE]: { name: "Mods", permissions: { a: Number(1n << 6n | 1n << 7n | 1n << 8n | 1n << 23n | 1n << 3n | 1n << 9n), d: 0 }, rank: 1, colour: "#E0195F", hoist: true },
          [MEMBER_ROLE]: { name: "Members", permissions: { a: 0, d: 0 }, rank: 5 },
        },
        default_permissions: Number((1n << 20n) | (1n << 21n) | (1n << 22n) | (1n << 26n) | (1n << 27n) | (1n << 29n)),
        system_messages: { user_joined: GENERAL },
        approximate_member_count: 3,
      },
    ],
    channels: [
      { channel_type: "TextChannel", _id: GENERAL, server: SERVER, name: "general", description: "Hello", role_permissions: { [MEMBER_ROLE]: { a: 0, d: Number(1n << 29n) } } },
      { channel_type: "TextChannel", _id: VOICE, server: SERVER, name: "Voice", voice: { max_users: 10 } },
      { channel_type: "TextChannel", _id: FORUM, server: SERVER, name: "help", forum: { tags: [{ id: "t1", name: "Bug", emoji: "🐛" }], require_tag: false } },
      { channel_type: "TextChannel", _id: THREAD, server: SERVER, name: "A thread", parent: GENERAL, thread: { owner: SAMI, archived: false, locked: false, tags: [], message_count: 2 } },
      { channel_type: "DirectMessage", _id: DM, active: true, recipients: [BOT, SAMI] },
    ],
    members: [
      member(BOT, { roles: [MOD_ROLE] }),
      member(OWNER),
      member(SAMI, { roles: [MEMBER_ROLE], nickname: "Sami N" }),
    ],
    emojis: [{ _id: id(40), parent: { type: "Server", id: SERVER }, creator_id: OWNER, name: "zrzur" }],
    voice_states: [{ id: VOICE, participants: [{ id: SAMI, joined_at: 0, is_receiving: true, is_publishing: true, screensharing: false, camera: false }] }],
  };
}

/** A logged-in bot with the Ready above */
export async function startBot({ routes = {}, options = {}, ready = readyPacket() } = {}) {
  const fetch = fakeApi({ "GET /users/@me": user(BOT, { bot: { owner: OWNER } }), ...routes });
  const client = new Client({
    token: "bot-token",
    apiUrl: API,
    wsUrl: "ws://gateway.test",
    cdnUrl: CDN,
    fetch,
    WebSocket: FakeSocket,
    ...options,
  });
  const loggedIn = client.login();
  await new Promise((r) => setTimeout(r, 0));
  const socket = FakeSocket.last;
  socket.push({ type: "Authenticated" });
  socket.push(ready);
  await loggedIn;
  return { client, fetch, socket, push: (p) => socket.push(p) };
}

export const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
