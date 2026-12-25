// A message built on the page "Bot", in the form that goes to Zrzur. The page draws its preview from the same file.

const some = (text) => (typeof text === 'string' && text.trim() ? text : undefined);
const image = (url) => (some(url) ? { url } : undefined);
/** Without what is empty. */
const full = (one) => Object.fromEntries(Object.entries(one).filter(([, value]) => value !== undefined && !(Array.isArray(value) && !value.length)));

const embed = (one) =>
    full({
        title: some(one.title),
        url: some(one.url),
        description: some(one.text),
        colour: some(one.colour),
        author: some(one.author) && { name: one.author },
        fields: (one.fields ?? []).filter((field) => some(field.name) && some(field.value)).map(({ name, value, inline }) => ({ name, value, inline: inline === true })),
        thumbnail_url: some(one.thumbnail),
        image_url: some(one.image),
        footer: some(one.footer) && { text: one.footer },
    });

const block = (one) => {
    if (one.kind === 'line') return { type: 'Separator', divider: true };
    if (one.kind === 'image') return image(one.image) && { type: 'Gallery', items: [image(one.image)] };
    if (!some(one.text)) return undefined;
    return one.kind === 'section' ? full({ type: 'Section', text: [one.text], thumbnail: image(one.image) }) : { type: 'Text', content: one.text };
};

/** { content, embeds, components }, with only what the message has. */
export function compose(message) {
    const blocks = (message.layout ?? []).map(block).filter(Boolean);
    const buttons = (message.buttons ?? [])
        .filter((one) => some(one.label) && (one.do !== 'link' || some(one.url)))
        .map((one) => full({ type: 'Button', label: one.label, emoji: some(one.emoji), ...(one.do === 'link' ? { style: 'Link', url: one.url } : { style: one.style || 'Secondary', custom_id: `own:${message.id}:${one.id}` }) }));
    const rows = [];
    for (let at = 0; at < buttons.length; at += 5) rows.push({ type: 'ActionRow', components: buttons.slice(at, at + 5) });
    const options = (message.menu ?? []).filter((one) => some(one.label)).map((one) => full({ label: one.label, description: some(one.about), emoji: some(one.emoji), value: one.id }));
    if (options.length) rows.push({ type: 'ActionRow', components: [full({ type: 'StringSelect', custom_id: `own-menu:${message.id}`, placeholder: some(message.menu_hint), options })] });
    return full({
        content: some(message.content),
        embeds: (message.embeds ?? []).map(embed).filter((one) => Object.keys(one).some((key) => key !== 'colour')),
        components: [...(blocks.length ? [full({ type: 'Container', components: blocks, accent: some(message.accent) })] : []), ...rows],
    });
}

/** The same with every "{user}" filled in, wherever text stands. Addresses and numbers of buttons stay as they are. */
export function fillIn(body, write) {
    const walk = (one, key) => {
        if (typeof one === 'string') return ['type', 'style', 'custom_id', 'value', 'colour', 'accent'].includes(key) || /url$/.test(key) ? one : write(one);
        if (Array.isArray(one)) return one.map((part) => walk(part, key));
        return one && typeof one === 'object' ? Object.fromEntries(Object.entries(one).map(([name, value]) => [name, name === 'value' && one.name ? write(value) : walk(value, name)])) : one;
    };
    return walk(body, '');
}
