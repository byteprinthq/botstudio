"""Greets people who join. Switch it on in settings.json, and "Server members" for your bot in the developer portal."""


def setup(bot, settings):
    options = settings.get("welcome") or {}
    if not options.get("on"):
        return
    bot.intents.add("GuildMembers")

    @bot.on("ServerMemberJoin")
    def joined(packet):
        room = bot.channels.get(options.get("room"))
        # Rooms belong to one server; on the others the bot stays quiet.
        if room and room.get("server") == packet["id"] and packet["user"] != bot.me["_id"]:
            text = options.get("text") or "Welcome {user}!"
            bot.send(room["_id"], text.replace("{user}", f"<@{packet['user']}>").replace("{server}", bot.servers[packet["id"]]["name"]))
