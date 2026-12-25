import { Fragment, type ReactNode } from 'react';
import type { Body, Embed, Part } from './message';
import { useWords } from './words';

/** The names behind <@id>, <#id> and <%id>. */
export type Names = { people: Record<string, string>; rooms: Record<string, string>; roles: Record<string, string> };
export const NO_NAMES: Names = { people: {}, rooms: {}, roles: {} };

const INLINE = /(\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\*(.+?)\*|_(.+?)_|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|<@(\w+)>|<#(\w+)>|<%(\w+)>|<t:(\d+)(?::\w)?>|\\([^\w\s]))/;

/** The marks of Zrzur as they look. Only text ever comes out of here, never HTML. */
function inline(text: string, names: Names): ReactNode {
    const found = INLINE.exec(text);
    if (!found) return text;
    const [whole, , bold, bold2, gone, slant, slant2, code, link, , person, room, role, time, sign] = found;
    const more = (one: string) => inline(one, names);
    const middle =
        bold || bold2 ? <strong>{more((bold || bold2)!)}</strong>
        : gone ? <s>{more(gone)}</s>
        : slant || slant2 ? <em>{more((slant || slant2)!)}</em>
        : code ? <code>{code}</code>
        : link ? <span className='botsx-say-link'>{more(link)}</span>
        : person ? <span className='botsx-say-name'>@{names.people[person] ?? person}</span>
        : room ? <span className='botsx-say-name'>#{names.rooms[room] ?? room}</span>
        : role ? <span className='botsx-say-name'>@{names.roles[role] ?? role}</span>
        : time ? new Date(Number(time) * 1000).toLocaleString()
        : sign;
    return (
        <>
            {text.slice(0, found.index)}
            {middle}
            {more(text.slice(found.index + whole.length))}
        </>
    );
}

export function Marked({ text, names = NO_NAMES }: { text: string; names?: Names }) {
    return (
        <>
            {text.slice(0, 4000).split('\n').map((line, at) => {
                const head = /^(#{1,3})\s+(.*)$/.exec(line);
                const list = /^\s*[-*]\s+(.*)$/.exec(line);
                const cite = /^>\s?(.*)$/.exec(line);
                return (
                    <Fragment key={at}>
                        {head ? (
                            <span className='botsx-say-head' data-size={head[1]!.length}>
                                {inline(head[2]!, names)}
                            </span>
                        ) : list ? (
                            <span className='botsx-say-item'>{inline(list[1]!, names)}</span>
                        ) : cite ? (
                            <span className='botsx-say-cite'>{inline(cite[1]!, names)}</span>
                        ) : (
                            <span className='botsx-say-line'>{line === '' ? '\u200b' : inline(line, names)}</span>
                        )}
                    </Fragment>
                );
            })}
        </>
    );
}

// Only from the web, and the page behind it does not learn where the reader is.
const Picture = ({ url, small }: { url?: string; small?: boolean }) =>
    url && /^https?:\/\//i.test(url) ? <img src={url} alt='' loading='lazy' referrerPolicy='no-referrer' className='botsx-say-picture' data-small={small || undefined} onError={({ currentTarget }) => (currentTarget.hidden = true)} onLoad={({ currentTarget }) => (currentTarget.hidden = false)} /> : null;

const Card = ({ one, names }: { one: Embed; names: Names }) => (
    <div className='botsx-say-card' style={{ borderInlineStartColor: one.colour }}>
        <div className='botsx-say-card-text'>
            {one.author && <p className='botsx-small'>{one.author.name}</p>}
            {one.title && <p className='botsx-strong' data-link={one.url ? '' : undefined}>{inline(one.title, names)}</p>}
            {one.description && <div><Marked text={one.description} names={names} /></div>}
            {!!one.fields?.length && (
                <dl className='botsx-say-fields'>
                    {one.fields.map((field, at) => (
                        <div key={at} data-inline={field.inline || undefined}>
                            <dt>{inline(field.name, names)}</dt>
                            <dd><Marked text={field.value} names={names} /></dd>
                        </div>
                    ))}
                </dl>
            )}
            <Picture url={one.image_url} />
            {one.footer && <p className='botsx-quiet'>{one.footer.text}</p>}
        </div>
        <Picture url={one.thumbnail_url} small />
    </div>
);

export interface Press {
    (custom: string, values?: string[]): void;
}

function Block({ one, names, press, busy }: { one: Part; names: Names; press?: Press; busy?: boolean }) {
    if (one.type === 'Text') return <div><Marked text={one.content ?? ''} names={names} /></div>;
    if (one.type === 'Separator') return <hr className='botsx-say-rule' />;
    if (one.type === 'Gallery') return <>{one.items?.map((item, at) => <Picture key={at} url={item.url} />)}</>;
    if (one.type === 'Section')
        return (
            <div className='botsx-say-section'>
                <div>{one.text?.map((text, at) => <Marked key={at} text={text} names={names} />)}</div>
                <Picture url={one.thumbnail?.url} small />
            </div>
        );
    if (one.type === 'Container')
        return (
            <div className='botsx-say-card' data-stack style={{ borderInlineStartColor: one.accent }}>
                {one.components?.map((part, at) => <Block key={at} one={part} names={names} press={press} busy={busy} />)}
            </div>
        );
    if (one.type !== 'ActionRow') return null;
    return (
        <div className='botsx-say-row'>
            {one.components?.map((part, at) =>
                part.type === 'Button' ? (
                    part.style === 'Link' ? (
                        <a key={at} className='botsx-say-button' href={/^https?:\/\//i.test(part.url ?? '') ? part.url : undefined} target='_blank' rel='noopener noreferrer'>
                            {[part.emoji, part.label].filter(Boolean).join(' ')}
                        </a>
                    ) : (
                        <button key={at} type='button' className='botsx-say-button' data-style={part.style} disabled={!press || busy || part.disabled} onClick={() => press?.(part.custom_id ?? '')}>
                            {[part.emoji, part.label].filter(Boolean).join(' ')}
                        </button>
                    )
                ) : part.options ? (
                    <select key={at} className='botsx-say-menu' aria-label={part.placeholder || part.options[0]?.label} disabled={busy} value='' onChange={({ target }) => press?.(part.custom_id ?? '', [target.value])}>
                        <option value='' disabled hidden>{part.placeholder ?? ''}</option>
                        {part.options.map((option) => (
                            <option key={option.value} value={option.value}>
                                {[option.emoji, option.label, option.description && `(${option.description})`].filter(Boolean).join(' ')}
                            </option>
                        ))}
                    </select>
                ) : null,
            )}
        </div>
    );
}

/** A message as Zrzur shows it. press: buttons and menus work, as in the play area. */
export function Shown({ body, who, bot, names = NO_NAMES, note, press, busy }: { body: Body; who: string; bot?: boolean; names?: Names; note?: string; press?: Press; busy?: boolean }) {
    const { t } = useWords();
    const empty = !body.content && !body.embeds?.length && !body.components?.length;
    return (
        <article className='botsx-say'>
            <p className='botsx-say-who'>
                <bdi className='botsx-strong'>{who}</bdi>
                {bot && <span className='botsx-quiet'>{t('bot')}</span>}
                {note && <span className='botsx-quiet'>{note}</span>}
            </p>
            {empty && <p className='botsx-quiet'>{t('nothing_in_it')}</p>}
            {body.content && <div><Marked text={body.content} names={names} /></div>}
            {body.embeds?.map((one, at) => <Card key={at} one={one} names={names} />)}
            {body.components?.map((one, at) => <Block key={at} one={one} names={names} press={press} busy={busy} />)}
        </article>
    );
}
