// Who may do something to whom.

/**
 * May this person, and may the bot, act on that member? null: yes. Otherwise the word that says why not.
 * That somebody may use the command at all is checked by Zrzur before it arrives; the order of roles is not.
 */
export async function whyNot(i, target) {
    const { guild, client } = i;
    if (target.id === i.user.id) return 'not.yourself';
    if (target.id === client.user.id) return 'not.me';
    if (target.id === guild.ownerId) return 'not.owner';
    if (i.user.id !== guild.ownerId && i.member.roles.highest.comparePositionTo(target.roles.highest) <= 0) return 'not.below_you';
    await guild.members.fetchMe();
    return target.manageable ? null : 'not.below_me';
}

/** The member behind an id, or null when they are not on the server. Asked anew: without the intent for members nobody tells the bot when their roles change. */
export async function memberOf(guild, id) {
    try {
        return await guild.members.fetch({ user: id, force: true });
    } catch (error) {
        if (error?.status === 404) return null;
        throw error;
    }
}

/** Rights that a button or a level must never hand out. */
const POWERFUL = ['Administrator', 'ManageGuild', 'ManageRoles', 'ManagePermissions', 'AssignRoles', 'ManageChannels', 'ManageMessages', 'ManageWebhooks', 'KickMembers', 'BanMembers', 'ModerateMembers', 'MentionEveryone'];

/** Can the bot give this role by itself? null: yes. Otherwise the word that says why not. */
export async function whyNotRole(guild, id) {
    const role = guild.roles.cache.get(id);
    if (!role) return 'role.gone';
    if (POWERFUL.some((right) => role.permissions.has(right))) return 'role.powerful';
    if (role.managed || role.raw.owner) return 'role.of_bot';
    const bot = await guild.members.fetchMe();
    return bot.id === guild.ownerId || bot.roles.highest.comparePositionTo(role) > 0 ? null : 'role.too_high';
}

/** Zrzur lets nobody else change the roles of the owner of a server. */
export const isOwner = (guild, id) => id === guild.ownerId;
