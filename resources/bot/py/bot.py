"""Your bot. The token comes from the panel, or from a file called .env; never write it into the code."""

import importlib
import json
import os
import signal
import sys
import time
import urllib.error
from pathlib import Path

from zrzur import Bot, Closed, ZrzurError

HERE = Path(__file__).resolve().parent


def settings():
    try:
        found = json.loads((HERE / "settings.json").read_text(encoding="utf8"))
        return found if isinstance(found, dict) else {}
    except FileNotFoundError:
        return {}
    except ValueError as error:
        print(f"settings.json cannot be read ({error}). The bot starts without it.", flush=True)
        return {}


def token():
    # Taken out of the surroundings: nothing the bot starts later needs it.
    found = os.environ.pop("ZRZUR_BOT_TOKEN", "").strip()
    if not found and (HERE / ".env").is_file():
        for line in (HERE / ".env").read_text(encoding="utf8").splitlines():
            name, _, value = line.partition("=")
            if name.strip() == "ZRZUR_BOT_TOKEN":
                found = value.strip().strip("\"'")
    return found


def main():
    secret = token()
    if not secret:
        print('There is no token yet. Open the page "Bot" in your panel and paste it there, or write ZRZUR_BOT_TOKEN=... into a file called .env.', flush=True)
        return 1
    bot = Bot(
        secret,
        os.environ.get("ZRZUR_API_URL") or "https://api.zrzur.com",
        os.environ.get("ZRZUR_WS_URL") or "wss://events.zrzur.com",
    )
    options = settings()

    # Every file in commands/ is a part of the bot. One with a mistake is left out, and the rest goes on.
    for file in sorted((HERE / "commands").glob("*.py")):
        try:
            importlib.import_module(f"commands.{file.stem}").setup(bot, options)
        except Exception as error:
            print(f"commands/{file.name} was left out: {error}", flush=True)

    stopped = False

    def stop(*_):
        nonlocal stopped
        if not stopped:
            stopped = True
            print("Stopping.", flush=True)
            bot.stop()

    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)

    def ready():
        count = len(bot.servers)
        print(f"{bot.me['username']} is online in {count} {'server' if count == 1 else 'servers'} with {len(bot._commands)} commands.", flush=True)

    pause = 5
    while not stopped:
        try:
            bot.run(ready)
        except Closed as closed:
            if "MEMBERS" in closed.reason.upper() and "GuildMembers" in bot.intents:
                print("Zrzur refused the intent for members. Switch it on for your bot in the developer portal. Starting without the welcome.", flush=True)
                bot.intents.discard("GuildMembers")
                continue
            print(f"Zrzur refused the bot: {closed.reason}", flush=True)
            return 1
        except ZrzurError as error:
            if error.status == 401:
                print('Zrzur refused the token. It is wrong, or a new one was made. Paste the current one on the page "Bot".', flush=True)
                return 1
            if error.status < 500 and error.status != 429:
                print(bot.hide(f"Could not sign in: {error}"), flush=True)
                return 1
            print(f"Zrzur does not answer. Trying again in {pause} seconds.", flush=True)
            time.sleep(pause)
        except (urllib.error.URLError, OSError) as error:
            print(bot.hide(f"Could not reach Zrzur: {error}. Trying again in {pause} seconds."), flush=True)
            time.sleep(pause)
        pause = min(pause * 2, 300)
    print("Stopped.", flush=True)
    return 0


if __name__ == "__main__":
    code = main()
    sys.stdout.flush()
    # Work that still waits for an answer of Zrzur does not hold up the stop.
    os._exit(code)
