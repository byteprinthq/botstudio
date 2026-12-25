# Your Zrzur bot

This bot runs as it is. It is written with [@zrzur/sdk](https://github.com/zrzur/sdk-js), the official library.

| | |
| --- | --- |
| `settings.json` | What the bot does. The page "Bot" of the panel writes it; you can also write it by hand. |
| `modules/` | The parts that can be switched on: welcome, tickets, levels and so on. |
| `commands/` | Your own code. Every `.js` file here is loaded. Begin with `hello.js`. |
| `lib/` | What the parts share. |
| `words/` | What the bot says, in seven languages. |
| `data/` | What the bot remembers. Keep it when you move the bot. |

**Token.** Make a bot at <https://developers.zrzur.com> and copy its token. In a panel with Bot Studio you paste it on the page "Bot". Anywhere else, write it into a file called `.env`:

    ZRZUR_BOT_TOKEN=the token

Never put the token into the code, and never send it to anybody. Whoever has it is the bot.

**Switching a part on**, in `settings.json`:

    { "language": "en", "modules": { "polls": { "on": true }, "welcome": { "on": true, "room": "id of a channel" } } }

The names of all settings stand at the top of each file in `modules/`. Welcome needs "Server members", and tickets with a transcript or answers to written questions need "Message content", switched on for your bot in the developer portal.

**On your own computer:** Node.js 22.3 or newer, then `npm install` and `npm start`.

MIT License. Copyright (c) 2026 Zrzur contributors.
