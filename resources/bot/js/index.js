// This file starts your bot. You may change everything in this folder: it is yours.
//
//   settings.json   what the bot does; the page "Bot" in your panel writes it
//   modules/        the parts the bot is made of: welcome, tickets, polls and more
//   commands/       commands of your own; hello.js shows how
//   words/          what the bot says, one file for each language
//   data/           what the bot remembers; do not edit it while the bot runs
//
// The token is never in one of these files. It comes from the setting ZRZUR_BOT_TOKEN of the server,
// or from a file called .env that you keep to yourself.
import { run } from './lib/run.js';

await run(import.meta.dirname);
