"""A command of your own. Copy this file, change it, restart the bot: the command is there."""


def setup(bot, settings):
    @bot.command("hello", "Says hello", description_localizations={"ar": "يلقي التحية"})
    def hello(i):
        i.reply(f"Hello, {i.name}!")
