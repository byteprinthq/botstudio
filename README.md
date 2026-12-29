# Bot Studio

Build and host bots for [Zrzur](https://zrzur.com) on your panel: from the token to online in a few steps, and most of it without code.

Made by [Zrzur](https://zrzur.com), part of [Bloxent](https://github.com/bloxent): extensions and a new look for Pterodactyl v2.

![The page of a bot with its state, its Zrzur servers and what it does](art/page.webp)

## What you get

- One card from nothing to online: token, name and picture, invite link, start.
- Eleven ready modules with forms: welcome, moderation, tickets, roles by buttons, polls, giveaways, levels, reminders, questions and answers, game servers, news from feeds.
- Commands of your own without code, and seven small examples for those who write code.
- A builder for messages with cards, buttons, menus and forms, a true preview, and the same message as code.
- An invite link that asks only for the rights the bot needs, and a list of what is missing on which server.
- A place to try the bot without Zrzur.
- For owners of a panel: two eggs with one press, JavaScript and Python, and limits that fit.

Seven languages: English, Arabic, German, French, Spanish, Russian, Chinese. The panel takes the entries in the menu ("Bot", "Bot Studio") from the package, so
those words stay English unless the extension Languages is installed.

## Every feature in pictures

### From nothing to online

Make a bot in the developer portal of Zrzur, paste its token, and follow the steps.

![The card with the steps, at the invite link](art/steps.webp)

### Modules with forms

Switch on what the bot should do. Channels and roles are chosen from a list, not typed in as numbers.

![The list of modules](art/modules.webp)

![The form of the module Tickets](art/module.webp)

### Messages

Text, cards, parts in a frame, buttons and menus. A button can show a message, open a form, give a role or open a link. The preview shows what Zrzur will show.

![A message and its preview](art/message.webp)

### Commands

What the bot knows and what Zrzur knows, side by side. You see the difference before you publish it.

![Commands of your own, commands on Zrzur, and examples in code](art/commands.webp)

### Try it

Write, use commands, press buttons and let somebody join. Nothing of it reaches Zrzur, and it works before there is a token.

![The place to try the bot, with an answer to a command](art/play.webp)

### What it may do

Every right and why it is needed, and what is missing on which server.

![Rights and intents](art/check.webp)

### What it remembers

The files in the folder `data`, to look at and to download.

![The data of the bot](art/data.webp)

### Name and picture

![The dialog for name and picture](art/profile.webp)

### For the owner of the panel

![Both eggs, the limits, and which extensions go with it](art/host.webp)

### In Arabic and on a phone

<img src="art/arabic.webp" width="66%" alt="The page in Arabic, from right to left"> <img src="art/phone.webp" width="26%" alt="The page on a phone">

## Install

You need Pterodactyl v2.

**In the panel.** Download the `.pteroext` file of the [newest release](https://github.com/bloxent/botstudio/releases/latest). In the admin area open **Extensions**, press **Install**,
choose the file and tick **Enable after install**. For an update do the same with the newer file; the panel asks before it replaces the old one.

**With one press.** Our page [Bloxent](https://github.com/bloxent/bloxent#install) in the admin area lists all our extensions, installs and updates them, and goes back when
you do not like a version. You bring it into the panel once.

**With one line.** [blx](https://github.com/bloxent/bloxent) is our tool for the machine the panel runs on. It installs, updates and takes back:

    blx install https://github.com/bloxent/botstudio

Then open "Bot Studio" in the admin menu and put in the eggs. A server made from one of them has "Bot" in its menu.

The eggs also work without Bloxent: import a file from `eggs/` into any Pterodactyl panel. The bot is then set up by its file `settings.json`.

| Egg | What is in it | Suggested limits |
|---|---|---|
| JavaScript | The ready bot with all modules and tools. Node.js 22.3 or newer, `@zrzur/sdk`. | 256 MB memory, 1 GB disk, half a core |
| Python | A small bot with commands and a welcome, for people who write their own. No modules, messages or place to try. | 128 MB memory, 512 MB disk, half a core |

In our runs on one small Zrzur server the JavaScript bot used about 35 MB of memory and the Python bot about 20 MB, with these limits set. Big servers were not tried.

## The token

Whoever has the token has the bot.

- The panel keeps it with the startup values of the server, like every other startup value: hidden from the page, but not encrypted in the database of the panel.
- The bot gets it when it starts, so whoever may change the files of the server and start it can also read it. Give these rights only to people you would trust with the bot.
- With an egg from somewhere else that shows the token under Startup, it is shown there. The eggs of Bot Studio hide it.
- Bot Studio never writes it to the activity log and never sends it to the browser. It goes only to the address of Zrzur in the settings of this extension.
- An administrator who changes it on the panel's own admin page, instead of here, does put it into the panel's activity log. That is how the panel works.
- "Look through the files" finds a token that stands in a file.
- When somebody may have seen it, make a new one in the developer portal and paste it here.

## What always holds

- An update of the ready bot leaves every file alone that you changed.
- When two people save at once, the second one is told and nothing is written over.
- What the bot says and does on Zrzur goes only through the public interface for bots.

Know this before you begin:

- Bot Studio cannot make the bot for you: that is done in the developer portal, by hand.
- On Zrzur, only the owner of a server can change the owner's own roles. A bot cannot give the owner a role, and says so.
- The role of the bot has to stand above the roles it gives. A new bot gets the lowest place, so move it up.
- Settings count from the next start of the bot. "Save and restart" does both.
- The place to try is not Zrzur: it does not know the roles and limits of your real server.

## Rights

| Right | What it allows |
|---|---|
| `view` | See the bot and how it is doing. Servers, modules and errors come from files, so they also need the right to read files. |
| `setup` | Token, name and picture. Also needs the rights to change startup values and files. |
| `modules` | Change what the bot does. Also needs the rights to change files. |

The page for eggs is for root administrators only.

## With other extensions

All of them are optional.

- **Plans:** who gets Bot Studio, and how many modules.
- **Shop:** sell bot servers. Make a product with one of the eggs yourself; Bot Studio does not make it for you.
- **Templates:** set up one bot and give it to others ready made.
- **Apps:** packages and the start of the program, for those who write code.
- **Alerts:** tells people when their bot goes off by itself.

## Your own Zrzur

If you host Zrzur yourself, set its addresses in the settings of this extension. Addresses inside your own network are refused until you name them there.

## Your own code

The ready bot is plain JavaScript. Put commands into `commands/`, one file each. The README in the folder of the bot shows how.

## What is kept

Servers, bots and their files stay as they are when you remove the extension:

    blx remove botstudio

Its table `botsx_bots` (the name and picture of each bot) stays in the database, and is used again when you install it again.

## Tests

```
bash tests/bot.sh                                        # the bot, against a pretended Zrzur
bash tests/eggs.sh                                       # both eggs, in Docker
php tests/units.php                                      # the panel side
node --experimental-strip-types --test tests/page.test.mjs
bash tests/panel.sh <panel>                              # everything through a test panel and its node
node tests/browser.mjs                                   # the page in a browser
node tests/host.mjs                                      # the page for the owner of the panel
```

## Help

This is part of [Bloxent](https://github.com/bloxent), a volunteer project by [Zrzur](https://zrzur.com), the open-source group chat for friends and communities.
Questions and wishes: the issues here, or the [Zrzur server](https://zrzur.cc/zrzur).

## Licence

[PolyForm Perimeter 1.0.0](LICENSE). Copyright (c) 2026 [Zrzur](https://zrzur.com). In plain words (the licence itself is what counts):

- You may use it for free, also on a panel you earn money with.
- You may read the code, change it for yourself, and send changes back.
- You may not sell it, sell a changed version, or offer something in its place, not even for free.
- The notice with our name stays in every copy.
- Parts that came from others keep their own licence. They are named in the file.

The source is open to read; it is not "open source" in the sense of the Open Source Initiative, because of the third point.

The line "Bloxent by Zrzur" has to stay visible. Where it is removed or hidden, the extensions of Bloxent stop until it is back. The panel, its servers and its files are not touched, and nothing is sent to us. Other changes to the code are allowed as the license says.
