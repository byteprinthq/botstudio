"""eggs/*.json from resources/bot: each egg carries its bot inside the install script, so that it works on any panel and asks nobody else for it."""
import base64
import hashlib
import io
import json
import lzma
import sys
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# Files with these names would be left out of the package of an extension, so they are kept under others.
NAMES = {"npm-package.json": "package.json", "dot-gitignore": ".gitignore"}


# One more whenever something in resources/bot/js changes after a release: then the page offers the newer base.
BASE = 1


def listed():
    """lib/base.json: which files the base brought, and how they were."""
    place = ROOT / "resources" / "bot" / "js"
    files = {}
    for file in sorted(place.rglob("*"), key=lambda one: one.relative_to(place).as_posix()):
        name = file.relative_to(place).as_posix()
        if file.is_file() and name != "lib/base.json":
            files[NAMES.get(name, name)] = hashlib.sha256(file.read_bytes()).hexdigest()
    return json.dumps({"version": BASE, "files": files}, indent=4) + "\n"


def pack(folder):
    """The same files give the same text: nothing in it changes from day to day."""
    place, packed = ROOT / "resources" / "bot" / folder, io.BytesIO()
    with tarfile.open(fileobj=packed, mode="w", format=tarfile.USTAR_FORMAT) as tar:
        for file in sorted(place.rglob("*"), key=lambda one: one.relative_to(place).as_posix()):
            if file.is_dir() or "__pycache__" in file.parts:
                continue
            name = file.relative_to(place).as_posix()
            about, body = tarfile.TarInfo(NAMES.get(name, name)), file.read_bytes().replace(b"\r\n", b"\n")
            about.size, about.mode = len(body), 0o644
            tar.addfile(about, io.BytesIO(body))
    # A tenth smaller than gzip, and the panel has room for 64 KB.
    text = base64.b64encode(lzma.compress(packed.getvalue(), preset=9 | lzma.PRESET_EXTREME)).decode()
    return "".join(text[at : at + 120] + "\n" for at in range(0, len(text), 120))


INSTALL = """#!/bin/ash
# Puts a working bot for Zrzur into the server.
# Files that are there already stay as they are. When the server has a bot of its own, nothing is added.
set -e
mkdir -p /mnt/server
cd /mnt/server
if [ -e @MAIN@ ] || [ -e package.json ] || [ -e requirements.txt ]; then
    [ -e @OURS@ ] || { echo "There is a bot here already. Nothing was changed."; exit 0; }
fi
new=$(mktemp -d)
# The text at the end is the bot itself: a packed folder with readable files. Look into it with: base64 -d | tar -tJ
base64 -d <<'BOT' | tar -xJ -C "$new"
@BOT@BOT
( cd "$new" && find . -type f ) | while read -r file; do
    [ -e "$file" ] && continue
    mkdir -p "$(dirname "$file")"
    cp "$new/$file" "$file"
done
rm -rf "$new"
@AFTER@echo "The bot is ready. It needs its token, then start it."
"""


def install(folder, main, ours, after=""):
    script = INSTALL
    for name, value in {"@MAIN@": main, "@OURS@": ours, "@BOT@": pack(folder), "@AFTER@": after}.items():
        script = script.replace(name, value)
    return script


def variable(name, env, description, value, rules, seen=True, change=False):
    return {"name": name, "description": description, "env_variable": env, "default_value": value, "user_viewable": seen, "user_editable": change, "rules": rules, "field_type": "text"}


SHARED = [
    variable("Bot token", "ZRZUR_BOT_TOKEN", "Made at developers.zrzur.com. Whoever has it is the bot, so it is shown to nobody. Bot Studio fills it in; without Bot Studio an administrator does, or the owner of the server writes it into the file .env.", "", "nullable|string|max:256", False),
    variable("Address of Zrzur", "ZRZUR_API_URL", "Only another one for a Zrzur of your own.", "https://api.zrzur.com", "required|url|max:200"),
    variable("Address for events", "ZRZUR_WS_URL", "Only another one for a Zrzur of your own.", "wss://events.zrzur.com", "required|string|regex:/^wss?:\\/\\/[^\\s\"\']+$/|max:200"),
]


def egg(name, description, images, startup, script, container, main, rule):
    return {
        "_comment": "Made by Zrzur for people who build and host bots for Zrzur. The bot in it is under the MIT License. Built from github.com/byteprinthq, extension Bot Studio.",
        "meta": {"version": "PTDL_v2", "update_url": None},
        "exported_at": "2026-12-25T00:00:00+00:00",
        "name": name,
        "author": "eggs@zrzur.com",
        "description": description,
        "features": [],
        "docker_images": images,
        "file_denylist": [],
        "startup": startup,
        # The first is what this bot says; the others are what bots written by hand often say.
        "config": {"files": "{}", "startup": json.dumps({"done": [" is online in ", "Logged in as ", "ready as "]}), "logs": "{}", "stop": "^C"},
        "scripts": {"installation": {"script": script, "container": container, "entrypoint": "ash"}},
        "variables": [*SHARED, variable("Start file", "BOT_FILE", "The file the bot begins with.", main, f"required|string|regex:/^(?!\\/)(?!.*\\.\\.)[\\w.\\/-]+\\.{rule}$/|max:100", True, True)],
    }


LIST = ROOT / "resources" / "bot" / "js" / "lib" / "base.json"
if "--check" in sys.argv:
    if LIST.read_text(encoding="utf8") != listed():
        sys.exit("lib/base.json is not up to date. Run python scripts/eggs.py")
else:
    LIST.write_text(listed(), encoding="utf8", newline="\n")

EGGS = {
    "zrzur-bot-javascript": egg(
        "Zrzur Bot (JavaScript)",
        "A bot for Zrzur that works from the first start: welcome, moderation, tickets, roles, polls, giveaways, levels, reminders, answers, game servers and news, each to be switched on. Written with the official library @zrzur/sdk, and yours to change.",
        {"Node.js 24": "ghcr.io/pterodactyl/yolks:nodejs_24", "Node.js 22": "ghcr.io/pterodactyl/yolks:nodejs_22"},
        "if [ package.json -nt node_modules/.package-lock.json ]; then npm install --omit=dev --no-audit --no-fund && touch node_modules/.package-lock.json; fi; exec node {{BOT_FILE}}",
        install("js", "index.js", "lib/bot.js", "npm install --omit=dev --no-audit --no-fund\ntouch node_modules/.package-lock.json\n"),
        "node:22-alpine",
        "index.js",
        "[cm]?js",
    ),
    "zrzur-bot-python": egg(
        "Zrzur Bot (Python)",
        "A small bot for Zrzur in Python, with commands and a welcome to begin with. It needs no packages. There is no official library for Python yet; the client that comes with it is short and readable.",
        {"Python 3.13": "ghcr.io/pterodactyl/yolks:python_3.13", "Python 3.12": "ghcr.io/pterodactyl/yolks:python_3.12"},
        "if [ requirements.txt -nt .local/installed ]; then python -m pip install --user --disable-pip-version-check -r requirements.txt && touch .local/installed; fi; exec python -u {{BOT_FILE}}",
        install("py", "bot.py", "zrzur.py"),
        "ghcr.io/pterodactyl/installers:alpine",
        "bot.py",
        "py",
    ),
}

old = []
for file, one in EGGS.items():
    size = len(one["scripts"]["installation"]["script"].encode())
    # The panel keeps the script in a column of 64 KB.
    if size > 65_000:
        sys.exit(f"{file}: the script has {size} bytes")
    path, text = ROOT / "eggs" / f"{file}.json", json.dumps(one, ensure_ascii=False, indent=4) + "\n"
    if "--check" in sys.argv:
        old += [file] if not path.exists() or path.read_text(encoding="utf8") != text else []
    else:
        path.write_text(text, encoding="utf8", newline="\n")
    print(file, size, "bytes of script")
if old:
    sys.exit(f"not up to date: {', '.join(old)}. Run python scripts/eggs.py")
