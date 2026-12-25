"""A small client for Zrzur bots on Python's own library alone: HTTP, the gateway, commands and events.

There is an official library for JavaScript; for Python there is none yet. This file speaks the documented protocol
directly and is short enough to read. What goes over the wire: https://github.com/zrzur/sdk-js/tree/main/docs/guide
"""

import base64
import json
import os
import random
import re
import socket
import ssl
import struct
import threading
import time
import traceback
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

# The last three have to be switched on for the bot in the developer portal.
INTENTS = {"Guilds": 1, "GuildMessages": 2, "DirectMessages": 4, "Reactions": 8, "VoiceStates": 16, "Interactions": 32, "MessageContent": 1024, "GuildMembers": 2048, "GuildPresences": 4096}
LARGEST = 32 * 1024 * 1024


class ZrzurError(Exception):
    """Zrzur said no. status is the number of the answer, kind is its word, for example MissingPermission."""

    def __init__(self, status, kind, detail=""):
        super().__init__(f"{kind}{f' ({detail})' if detail else ''}, answer {status}")
        self.status, self.kind = status, kind


class Closed(Exception):
    def __init__(self, code, reason):
        super().__init__(reason or f"the connection ended ({code})")
        self.code, self.reason = code, reason


class NoRedirects(urllib.request.HTTPRedirectHandler):
    """The token goes to Zrzur and nowhere it might point to."""

    def redirect_request(self, *_):
        return None


class Socket:
    """Just enough of RFC 6455 for messages of text."""

    def __init__(self, url):
        parts = urlparse(url)
        port = parts.port or (443 if parts.scheme == "wss" else 80)
        self.sock = socket.create_connection((parts.hostname, port), timeout=20)
        if parts.scheme == "wss":
            self.sock = ssl.create_default_context().wrap_socket(self.sock, server_hostname=parts.hostname)
        key = base64.b64encode(os.urandom(16)).decode()
        self.sock.sendall(
            f"GET {parts.path or '/'}?version=1&format=json HTTP/1.1\r\nHost: {parts.netloc}\r\nUpgrade: websocket\r\n"
            f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode()
        )
        head = b""
        while b"\r\n\r\n" not in head:
            head += self._read(1)
            if len(head) > 16_384:
                raise ConnectionError("no answer of a gateway")
        if b" 101 " not in head.split(b"\r\n")[0]:
            raise ConnectionError("the gateway did not open")
        # Zrzur answers a Ping every 20 seconds: a silence of a minute means that the line is dead.
        self.sock.settimeout(60)
        self.lock = threading.Lock()

    def _read(self, count):
        data = bytearray()
        while len(data) < count:
            some = self.sock.recv(min(count - len(data), 65_536))
            if not some:
                raise ConnectionError("the connection ended")
            data += some
        return bytes(data)

    def send(self, payload, opcode=1):
        payload = payload.encode() if isinstance(payload, str) else payload
        length = len(payload)
        head = bytes([0x80 | opcode])
        if length < 126:
            head += bytes([0x80 | length])
        elif length < 65_536:
            head += bytes([0x80 | 126]) + struct.pack("!H", length)
        else:
            head += bytes([0x80 | 127]) + struct.pack("!Q", length)
        mask = os.urandom(4)
        with self.lock:
            self.sock.sendall(head + mask + bytes(byte ^ mask[at % 4] for at, byte in enumerate(payload)))

    def receive(self):
        message = bytearray()
        while True:
            first, second = self._read(2)
            length = second & 0x7F
            if length == 126:
                length = struct.unpack("!H", self._read(2))[0]
            elif length == 127:
                length = struct.unpack("!Q", self._read(8))[0]
            if len(message) + length > LARGEST:
                raise ConnectionError("a message was too long")
            payload = self._read(length)
            opcode = first & 0x0F
            if opcode == 0x8:
                code = struct.unpack("!H", payload[:2])[0] if len(payload) >= 2 else 1005
                raise Closed(code, payload[2:].decode(errors="replace"))
            if opcode == 0x9:
                self.send(payload, 0xA)
            elif opcode != 0xA:
                message += payload
                if first & 0x80:
                    return message.decode()

    def close(self):
        try:
            self.send(struct.pack("!H", 1000), 0x8)
        except OSError:
            pass
        self.sock.close()


class Interaction:
    """Somebody used a command. Answer within three seconds, or call later() first when it takes longer."""

    def __init__(self, bot, data):
        self.bot, self.data = bot, data
        self.user = data["user"]
        self.name = self.user.get("display_name") or self.user["username"]
        self.server, self.channel = data.get("server_id"), data.get("channel_id")
        command = data.get("command") or {}
        self.command = command.get("name", "")
        self.options = {one["name"]: one.get("value") for one in command.get("options") or []}
        self.answered = False

    def _callback(self, kind, content=None, private=False):
        body = {"type": kind}
        if kind == "Message":
            body["data"] = {"content": content[:2000], "ephemeral": private}
        elif private:
            body["data"] = {"ephemeral": True}
        self.answered = True
        return self.bot.api("POST", f"/interactions/{self.data['_id']}/{self.data['token']}/callback", body)

    def reply(self, content, private=False):
        """private: only the person sees it."""
        return self._callback("Message", str(content), private)


class Bot:
    def __init__(self, token, api, gateway, intents=("Guilds", "GuildMessages", "Interactions")):
        self._token, self._api, self._gateway = token, api.rstrip("/"), gateway.rstrip("/")
        self.intents = set(intents)
        self.me, self.servers, self.channels = None, {}, {}
        self._commands, self._events = {}, {}
        self._socket, self._stop = None, threading.Event()
        self._work = ThreadPoolExecutor(max_workers=8)
        self._open = urllib.request.build_opener(NoRedirects).open

    # What your bot does

    def command(self, name, description, options=(), **more):
        """@bot.command("hello", "Says hello") over a function that takes the interaction."""

        def add(work):
            self._commands[name] = ({"name": name, "description": description, "options": list(options), **more}, work)
            return work

        return add

    def on(self, event):
        """@bot.on("ServerMemberJoin") over a function that takes the packet, as Zrzur sends it."""

        def add(work):
            self._events.setdefault(event, []).append(work)
            return work

        return add

    def send(self, channel, content):
        return self.api("POST", f"/channels/{channel}/messages", {"content": str(content)[:2000]})

    # The way to Zrzur

    def hide(self, text):
        return re.sub(r"zrzur_bot_[0-9A-Z]{26}\.[\w-]+", "[token]", str(text)).replace(self._token or "\0", "[token]")

    def api(self, method, path, body=None):
        """Any route of Zrzur. Waits and asks again when Zrzur says it was too much at once."""
        for attempt in range(4):
            request = urllib.request.Request(
                self._api + path,
                method=method,
                data=None if body is None else json.dumps(body).encode(),
                headers={"x-bot-token": self._token, "content-type": "application/json", "user-agent": "zrzur-python-bot/1"},
            )
            try:
                with self._open(request, timeout=20) as answer:
                    text = answer.read(LARGEST).decode()
                    return json.loads(text) if text else None
            except urllib.error.HTTPError as error:
                text = error.read(65_536).decode(errors="replace")
                try:
                    said = json.loads(text)
                    said = said if isinstance(said, dict) else {}
                except ValueError:
                    said = {}
                if error.code == 429 and attempt < 3 and said.get("type") != "InSlowmode":
                    self._stop.wait(min(max(float(said.get("retry_after") or 1000) / 1000, 0.2), 30))
                    continue
                raise ZrzurError(error.code, said.get("type", "Unknown"), str(said.get("permission", ""))) from None

    def trouble(self, error):
        """Where it happened in your files, and what: without the token."""
        here = os.path.dirname(os.path.abspath(__file__))
        place = [one for one in traceback.extract_tb(error.__traceback__) if one.filename.startswith(here) and os.path.basename(one.filename) != "zrzur.py"]
        where = f" ({os.path.relpath(place[-1].filename, here)}:{place[-1].lineno})" if place else ""
        print(self.hide(f"{type(error).__name__}: {error}{where}"), flush=True)

    def _safely(self, work, given, interaction=None):
        try:
            work(given)
        except Exception as error:  # one mistake must not take the bot away from everybody
            self.trouble(error)
            if interaction and not interaction.answered:
                try:
                    interaction.reply("Something went wrong in the bot. Its owner can see what.", private=True)
                except Exception:
                    pass

    def _packet(self, packet):
        kind = packet.get("type")
        if kind == "Bulk":
            for one in packet.get("v", []):
                self._packet(one)
            return
        if kind == "ServerCreate":
            self.servers[packet["id"]] = packet["server"]
            self.channels.update({one["_id"]: one for one in packet.get("channels", [])})
        elif kind == "ServerDelete" or (kind == "ServerMemberLeave" and packet.get("user") == self.me["_id"]):
            self.servers.pop(packet["id"], None)
        elif kind == "ChannelCreate":
            self.channels[packet["_id"]] = packet
        elif kind == "ChannelDelete":
            self.channels.pop(packet["id"], None)
        elif kind == "InteractionCreate":
            interaction = Interaction(self, packet["interaction"])
            found = self._commands.get(interaction.command)
            if packet["interaction"].get("type") == "Command" and found:
                self._work.submit(self._safely, found[1], interaction, interaction)
        for work in self._events.get(kind, []):
            self._work.submit(self._safely, work, packet)

    def _session(self, ready):
        self._socket = Socket(self._gateway)
        bits = sum(INTENTS[name] for name in self.intents)
        # The token goes in a message, never in the address.
        self._socket.send(json.dumps({"type": "Authenticate", "token": self._token, "intents": bits}))
        over = threading.Event()

        def beat():
            while not over.wait(20):
                try:
                    self._socket.send(json.dumps({"type": "Ping", "data": int(time.time() * 1000)}))
                except OSError:
                    return

        threading.Thread(target=beat, daemon=True).start()
        try:
            while not self._stop.is_set():
                packet = json.loads(self._socket.receive())
                if packet.get("type") == "Error":
                    wrong = (packet.get("data") or {}).get("type", "")
                    if wrong == "InvalidSession":
                        raise ZrzurError(401, wrong)
                    # A refused intent: the line is closed next, and the reason stands there.
                    print(self.hide(f"Zrzur says: {wrong}"), flush=True)
                elif packet.get("type") == "Ready":
                    self.servers = {one["_id"]: one for one in packet.get("servers", [])}
                    self.channels = {one["_id"]: one for one in packet.get("channels", [])}
                    ready()
                else:
                    self._packet(packet)
        finally:
            over.set()
            self._socket.sock.close()

    def run(self, ready):
        """Signs in and stays: a line that breaks is opened again. Returns when stop() was called."""
        self.me = self.api("GET", "/users/@me")
        self.api("PUT", f"/applications/{self.me['_id']}/commands", [about for about, _ in self._commands.values()])
        pause = 1

        def online():
            nonlocal pause
            pause = 1
            ready()

        while not self._stop.is_set():
            try:
                self._session(online)
            except Closed as closed:
                if closed.code == 4014 or "disallowed intents" in closed.reason.lower():
                    raise
                if not self._stop.is_set():
                    print(self.hide(f"The connection ended: {closed}"), flush=True)
            except (OSError, ValueError) as error:
                if not self._stop.is_set():
                    print(self.hide(f"The connection broke: {error}"), flush=True)
            self._stop.wait(pause + random.random())
            pause = min(pause * 2, 60)

    def stop(self):
        self._stop.set()
        if self._socket:
            self._socket.close()
        self._work.shutdown(wait=False, cancel_futures=True)
