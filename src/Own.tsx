import { Button, CopyOnClick, Input, Select, toast } from '@pterodactyl/sdk';
import { useState } from 'react';
import type { FieldAbout, Options, Settings, Studio } from './api';
import { useBot } from './ask';
import { blank, Fields, newId, slug } from './Fields';
import { codeOf, compose, fillIn } from './message';
import type { Draft } from './Modules';
import { Ask, Empty, Field, Quiet } from './parts';
import { Shown } from './Preview';
import { useWords } from './words';

export type List = 'messages' | 'forms' | 'commands';
const LISTS: List[] = ['messages', 'forms', 'commands'];

export const ownOf = (settings: Settings, list: List) => (settings.modules.own?.[list] ?? []) as Options[];
/** The part of the bot behind it is on as soon as there is something in it. */
export const withOwn = (settings: Settings, list: List, rows: Options[]): Settings => {
    const own: Options = { ...settings.modules.own, [list]: rows };
    return { ...settings, modules: { ...settings.modules, own: { ...own, on: LISTS.some((one) => (own[one] as Options[] | undefined)?.length) } } };
};

/** Messages, forms or commands: a list, and one of them opened. */
export function Own({ data, draft, list }: { data: Studio; draft: Draft; list: List }) {
    const { t } = useWords();
    const [open, setOpen] = useState<string | null>(null);
    const [adding, setAdding] = useState(false);
    const rows = ownOf(draft.now, list);
    const about = data.modules.own!.fields[list]!;
    const set = (next: Options[]) => draft.set(withOwn(draft.now, list, next));
    const one = rows.find((row) => row.id === open);
    if (one) {
        return <Editor data={data} draft={draft} list={list} one={one} fields={about.fields!} back={() => setOpen(null)} change={(next) => set(rows.map((row) => (row.id === one.id ? next : row)))} />;
    }
    const full = rows.length >= about.max!;
    return (
        <section className='botsx-box'>
            <div className='botsx-line'>
                <div className='botsx-grow'>
                    <h2>{t(`own.${list}`)}</h2>
                    <Quiet>{t(`own.${list}_text`)}</Quiet>
                </div>
                <Button isSecondary disabled={!data.can.modules || full} onClick={() => setAdding(true)}>
                    {t(`own.${list}_new`)}
                </Button>
            </div>
            {!!rows.length && (
                <ul className='botsx-lines'>
                    {rows.map((row) => (
                        <li key={row.id as string}>
                            <div className='botsx-grow'>
                                <bdi className='botsx-strong'>{list === 'commands' ? `/${row.name}` : (row.name as string)}</bdi>
                                <p className='botsx-quiet'>{list === 'commands' ? (row.about as string) : list === 'messages' ? ((row.content as string) || '').slice(0, 90) : (row.title as string)}</p>
                            </div>
                            <div className='botsx-buttons'>
                                <Button isSecondary disabled={!data.can.modules} onClick={() => set(rows.filter((other) => other !== row))}>
                                    {t('take_out')}
                                </Button>
                                <Button isSecondary onClick={() => setOpen(row.id as string)}>
                                    {t('set_up')}
                                </Button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            {adding && (
                <New
                    list={list}
                    taken={[...rows.map((row) => row.name as string), ...(list === 'commands' ? ['hello', ...Object.values(data.modules).flatMap((one) => one.commands ?? [])] : [])]}
                    onClose={() => setAdding(false)}
                    onDone={(given) => {
                        const id = newId();
                        set([...rows, { ...blank(about.fields!), ...given, id }]);
                        setAdding(false);
                        setOpen(id);
                    }}
                />
            )}
        </section>
    );
}

function New({ list, taken, onClose, onDone }: { list: List; taken: string[]; onClose: () => void; onDone: (given: Options) => void }) {
    const { t } = useWords();
    const [name, setName] = useState('');
    const [about, setAbout] = useState('');
    const command = list === 'commands';
    const twice = taken.includes(name.trim());
    const ready = !!name.trim() && !twice && (!command || !!about.trim());
    const done = () => ready && onDone({ name: name.trim(), ...(command ? { about: about.trim() } : list === 'forms' ? { title: name.trim().slice(0, 45) } : {}) });
    return (
        <Ask
            title={t(`own.${list}_new`)}
            onClose={onClose}
            footer={
                <div className='botsx-buttons'>
                    <Button isSecondary onClick={onClose}>
                        {t('cancel')}
                    </Button>
                    <Button disabled={!ready} onClick={done}>
                        {t('create')}
                    </Button>
                </div>
            }
        >
            <form
                className='botsx-stack'
                onSubmit={(event) => {
                    event.preventDefault();
                    done();
                }}
            >
                <h2 className='botsx-ask-title'>{t(`own.${list}_ask`)}</h2>
                <Field label={t(`field.own_${list}_name`)} help={command ? t('help.own_commands_name') : undefined} error={twice ? t('taken') : undefined}>
                    {(id) => <Input id={id} autoFocus dir='auto' maxLength={command ? 32 : 60} value={name} onChange={({ target }) => setName(command ? slug(target.value) : target.value)} />}
                </Field>
                {command && (
                    <Field label={t('field.own_commands_about')}>{(id) => <Input id={id} dir='auto' maxLength={100} value={about} onChange={({ target }) => setAbout(target.value)} />}</Field>
                )}
                <button type='submit' hidden />
            </form>
        </Ask>
    );
}

function Editor({ data, draft, list, one, fields, back, change }: { data: Studio; draft: Draft; list: List; one: Options; fields: Record<string, FieldAbout>; back: () => void; change: (next: Options) => void }) {
    const { t } = useWords();
    const message = list === 'messages';
    // What the names in braces would be, so that the preview reads like a real message.
    const example: Record<string, string> = { user: '**@Lina**', name: 'Lina', server: data.live?.servers[0]?.name ?? t('example_server'), count: String(data.live?.servers[0]?.members ?? 128) };
    const body = message && fillIn(compose(one), (text) => text.replaceAll(/\{(\w+)\}/g, (whole, name: string) => example[name] ?? whole));
    return (
        <div className='botsx-stack botsx-in'>
            <div>
                <Button isSecondary onClick={back}>
                    {t(`own.${list}_all`)}
                </Button>
            </div>
            <div className={message ? 'botsx-beside' : undefined}>
                <section className='botsx-box'>
                    <h2 className='botsx-ask-title'>
                        <bdi>{list === 'commands' ? `/${one.name}` : (one.name as string)}</bdi>
                    </h2>
                    <fieldset disabled={!data.can.modules} className='botsx-bare'>
                        <Fields name={`own_${list}`} fields={fields} value={one} live={data.live} lists={draft.now.modules.own} onChange={change} />
                    </fieldset>
                </section>
                {body && (
                    <section className='botsx-box botsx-stay'>
                        <h2>{t('preview')}</h2>
                        <Shown body={body} who={data.bot?.name ?? t('bot')} bot />
                        <div className='botsx-buttons'>
                            <CopyOnClick text={codeOf(one, one.name as string)} showInNotification={false}>
                                <Button type='button' isSecondary>
                                    {t('copy_code')}
                                </Button>
                            </CopyOnClick>
                        </div>
                        <Send data={data} id={one.id as string} changed={draft.changed} />
                    </section>
                )}
            </div>
        </div>
    );
}

/** Into a room of the server, now. The bot sends what is saved. */
function Send({ data, id, changed }: { data: Studio; id: string; changed: boolean }) {
    const { t } = useWords();
    const [room, setRoom] = useState('');
    const { ask, busy } = useBot();
    const rooms = (data.live?.servers ?? []).flatMap((server) => server.rooms.map((one) => ({ value: one.id, label: data.live!.servers.length > 1 ? `${one.name} (${server.name})` : one.name })));
    if (data.state !== 'running' || !rooms.length) return <Quiet>{t('send_off')}</Quiet>;
    return (
        <div className='botsx-stack'>
            <Field label={t('send_to')} help={changed ? t('send_save') : undefined}>
                {(field) => <Select id={field} value={room} placeholder={t('choose')} options={rooms} onChange={(next) => setRoom(String(next))} />}
            </Field>
            <Button
                isSecondary
                disabled={!room || changed || busy || !data.can.modules}
                onClick={async () => {
                    if (await ask({ do: 'send', message: id, room })) toast.success(t('sent'));
                }}
            >
                {t('send')}
            </Button>
        </div>
    );
}

export function Messages({ data, draft }: { data: Studio; draft: Draft }) {
    const { t } = useWords();
    if (!data.can.files || !data.settings) return <Empty title={t('no_files')} />;
    if (data.base?.kind !== 'ours') return <Empty title={t('needs_base')} />;
    return (
        <div className='botsx-stack botsx-in'>
            <Own data={data} draft={draft} list='messages' />
            <Own data={data} draft={draft} list='forms' />
        </div>
    );
}
