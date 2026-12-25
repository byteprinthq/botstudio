"""A command with an option: the bot chooses for you."""

import random
import re


def setup(bot, settings):
    @bot.command(
        "choose",
        "The bot chooses one of several things",
        [{"type": "String", "name": "from", "description": "Several things, with commas between them", "required": True, "max_length": 500}],
        description_localizations={"ar": "يختار البوت واحدًا من عدة أشياء"},
    )
    def choose(i):
        things = [one.strip() for one in re.split("[,،;؛]", i.options["from"]) if one.strip()]
        if len(things) < 2:
            return i.reply("Write at least two things, with commas between them.", private=True)
        # An @ in an answer would call people; this sign after it takes that away.
        i.reply(random.choice(things).replace("@", "@\u200b").replace("<", "<\u200b"))
