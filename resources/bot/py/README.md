# Your Zrzur bot in Python

This bot runs as it is and needs nothing but Python 3.10 or newer. There is no official library for Python yet; `zrzur.py` is a small client that speaks to Zrzur directly.

| | |
| --- | --- |
| `bot.py` | The start. |
| `commands/` | Your own code. Every `.py` file here is loaded. Begin with `hello.py`. |
| `settings.json` | Settings your code can read. The welcome is switched on here. |
| `zrzur.py` | The way to Zrzur: commands, events, and `bot.api()` for every other route. |

**Token.** Make a bot at <https://developers.zrzur.com> and copy its token. In a panel with Bot Studio you paste it on the page "Bot". Anywhere else, write it into a file called `.env`:

    ZRZUR_BOT_TOKEN=the token

Never put the token into the code, and never send it to anybody. Whoever has it is the bot.

**More packages:** write them into a file called `requirements.txt`; they are installed at the next start.

MIT License. Copyright (c) 2026 Zrzur contributors.
