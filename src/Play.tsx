import { Button, Input, Select, Switch, TextArea } from '@pterodactyl/sdk';
import { useEffect, useRef, useState } from 'react';
import type { Studio } from './api';
import { useBot } from './ask';
import type { Body, Part } from './message';
import { Ask, Empty, Field, Quiet } from './parts';
import { Shown, type Names } from './Preview';
import { useWords } from './words';

interface Option {
    type: string;
    name: string;
    description?: string;
    required?: boolean;
    choices?: { name: string; value: string | number }[];
    options?: Option[];
}
interface World {
    room: string;
    rooms: { id: string; name: string }[];
    people: { id: string; name: string; bot: boolean }[];
    roles: { id: string; name: string }[];
    messages: (Body & { id: string; channel: string; author: string; private: boolean; changed: boolean; files: number; poll?: { question: string; answers: { text?: string }[] } })[];
    modal: { custom_id: string; title: string; components: Part[] } | null;
    commands: { name: string; type?: string; description?: string; options?: Option[] }[];
    asleep: { id: string }[];
    notes: string[];
    refused?: boolean;
}
type Given = Record<string, string | boolean>;

/** The bot on a server that exists only on this page: nothing of it reaches Zrzur. */
export function Play({ data, changed }: { data: Studio; changed: boolean }) {
    const { t } = useWords();
    const { ask, busy } = useBot<World>();
    const [world, setWorld] = useState<World | null>(null);
    const [as, setAs] = useState<'owner' | 'member'>('owner');
    const [text, setText] = useState('');
    const end = useRef<HTMLDivElement>(null);
    const last = world?.messages.at(-1)?.id;
    // In braces: newer browsers answer with a promise, and React would take that for something to call at the end.
    useEffect(() => {
        end.current?.scrollIntoView({ block: 'nearest' });
    }, [last]);

    if (!data.can.files || !data.can.modules) return <Empty title={t('no_files')} />;
    if (data.base?.kind !== 'ours') return <Empty title={t('needs_base')} />;
    const act = async (body: Record<string, unknown>) => {
        const next = await ask({ do: 'play', as, ...body });
        if (next) setWorld(next);
        return next;
    };
    if (!world) {
        const off = data.state !== 'running';
        return (
            <Empty title={t('play.title')}>
                <Quiet>{t('play.text')}</Quiet>
                {off && <Quiet>{t(data.can.start ? 'play.off' : 'play.may_not')}</Quiet>}
                <Button isLoading={busy} disabled={busy || (off && !data.can.start)} onClick={() => void act({ act: 'open' })}>
                    {t('play.open')}
                </Button>
            </Empty>
        );
    }
    const names: Names = {
        people: Object.fromEntries(world.people.map((one) => [one.id, one.name])),
        rooms: Object.fromEntries(world.rooms.map((one) => [one.id, one.name])),
        roles: Object.fromEntries(world.roles.map((one) => [one.id, one.name])),
    };
    const here = world.messages.filter((one) => one.channel === world.room);
    return (
        <div className='botsx-stack botsx-in'>
            {changed && <p className='botsx-note'>{t('play.unsaved')}</p>}
            <div className='botsx-beside'>
                <section className='botsx-box'>
                    <div className='botsx-columns'>
                        <Field label={t('play.room')}>
                            {(id) => <Select id={id} value={world.room} options={world.rooms.map((one) => ({ value: one.id, label: one.name }))} onChange={(room) => setWorld({ ...world, room: String(room) })} />}
                        </Field>
                        <Field label={t('play.as')}>
                            {(id) => <Select id={id} value={as} options={[{ value: 'owner', label: t('play.owner') }, { value: 'member', label: t('play.member') }]} onChange={(next) => setAs(next as 'owner' | 'member')} />}
                        </Field>
                    </div>
                    <div className='botsx-talk' role='log' aria-label={t('play.title')} tabIndex={0}>
                        {!here.length && <Quiet>{t('play.empty')}</Quiet>}
                        {here.map((one) => (
                            <Shown
                                key={one.id}
                                body={one.poll ? { content: `**${one.poll.question}**\n${one.poll.answers.map((answer) => `- ${answer.text ?? ''}`).join('\n')}` } : one}
                                who={(world.people.find((person) => person.id === one.author)?.bot && data.bot?.name) || (names.people[one.author] ?? '?')}
                                bot={world.people.find((person) => person.id === one.author)?.bot}
                                names={names}
                                note={[one.private && t('play.private'), one.changed && t('play.changed'), one.files > 0 && t('play.files', { count: one.files })].filter(Boolean).join(t('comma'))}
                                busy={busy}
                                press={(custom, values) => void act({ act: 'press', room: one.channel, message: one.id, custom, ...(values ? { values } : {}) })}
                            />
                        ))}
                        <div ref={end} />
                    </div>
                    <form
                        className='botsx-write'
                        onSubmit={async (event) => {
                            event.preventDefault();
                            if (text.trim() && (await act({ act: 'write', room: world.room, content: text }))) setText('');
                        }}
                    >
                        <Input aria-label={t('play.write')} placeholder={t('play.write')} dir='auto' maxLength={2000} value={text} onChange={({ target }) => setText(target.value)} />
                        <Button isSecondary type='submit' disabled={busy || !text.trim()}>
                            {t('play.send')}
                        </Button>
                    </form>
                </section>
                <div className='botsx-stack'>
                    <Command world={world} busy={busy} run={(name, options) => act({ act: 'command', room: world.room, name, options })} />
                    <section className='botsx-box'>
                        <h2>{t('play.more')}</h2>
                        <div className='botsx-buttons'>
                            <Button isSecondary disabled={busy} onClick={() => void act({ act: 'join', room: world.room })}>
                                {t('play.join')}
                            </Button>
                            <Button isSecondary disabled={busy} onClick={() => void act({ act: 'open' })}>
                                {t('play.anew')}
                            </Button>
                        </div>
                    </section>
                    {!!world.notes.length && (
                        <section className='botsx-box'>
                            <h2>{t('errors')}</h2>
                            <ul className='botsx-lines'>
                                {world.notes.map((note, at) => (
                                    <li key={at}>
                                        <code className='botsx-code' dir='ltr'>
                                            {note}
                                        </code>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                </div>
            </div>
            {world.modal && <Form key={world.modal.custom_id} modal={world.modal} busy={busy} onClose={() => setWorld({ ...world, modal: null })} onSend={(fields) => void act({ act: 'form', room: world.room, custom: world.modal!.custom_id, fields })} />}
        </div>
    );
}

function Command({ world, busy, run }: { world: World; busy: boolean; run: (name: string, options: unknown[]) => Promise<World | null> }) {
    const { t } = useWords();
    const all = world.commands.filter((one) => (one.type ?? 'ChatInput') === 'ChatInput');
    const [name, setName] = useState(all[0]?.name ?? '');
    const [inner, setInner] = useState('');
    const [given, setGiven] = useState<Given>({});
    const [refused, setRefused] = useState(false);
    const command = all.find((one) => one.name === name);
    const subs = command?.options?.filter((one) => one.type === 'SubCommand') ?? [];
    const sub = subs.find((one) => one.name === inner) ?? subs[0];
    const options = (sub ? sub.options : command?.options) ?? [];
    const ready = options.every((one) => !one.required || one.type === 'Boolean' || (given[one.name] ?? '') !== '');
    const start = (next: string) => {
        setGiven({});
        setRefused(false);
        return next;
    };
    const go = async () => {
        const filled = options
            .filter((one) => one.type === 'Boolean' ? given[one.name] !== undefined || one.required : (given[one.name] ?? '') !== '')
            .map((one) => {
                const value = given[one.name] ?? false;
                return { name: one.name, type: one.type, value: one.type === 'Integer' ? Math.trunc(Number(value)) : one.type === 'Number' ? Number(value) : value };
            });
        const next = await run(name, sub ? [{ name: sub.name, type: 'SubCommand', options: filled }] : filled);
        setRefused(next?.refused === true);
    };
    const places: Record<string, { id: string; name: string }[]> = { User: world.people, Role: world.roles, Channel: world.rooms };
    return (
        <section className='botsx-box'>
            <h2>{t('play.command')}</h2>
            {!command ? (
                <Quiet>{t('play.no_commands')}</Quiet>
            ) : (
                <form
                    className='botsx-stack'
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (ready && !busy) void go();
                    }}
                >
                    <Field label={t('play.which')} help={command.description}>
                        {(id) => <Select id={id} value={name} options={all.map((one) => ({ value: one.name, label: `/${one.name}` }))} onChange={(next) => setName(start(String(next)))} />}
                    </Field>
                    {sub && (
                        <Field label={t('play.part')} help={sub.description}>
                            {(id) => <Select id={id} value={sub.name} options={subs.map((one) => ({ value: one.name, label: one.name }))} onChange={(next) => setInner(start(String(next)))} />}
                        </Field>
                    )}
                    {options.map((one) => {
                        const set = (value: string | boolean) => setGiven({ ...given, [one.name]: value });
                        const list = places[one.type]?.map((place) => ({ value: place.id, label: place.name })) ?? one.choices?.map((choice) => ({ value: String(choice.value), label: choice.name }));
                        if (one.type === 'Boolean') return <Switch key={one.name} label={one.name} description={one.description} checked={given[one.name] === true} onChange={set} />;
                        return (
                            <Field key={one.name} label={one.name} help={one.description}>
                                {(id) =>
                                    list ? (
                                        <Select id={id} value={(given[one.name] as string) ?? ''} options={[{ value: '', label: t(one.required ? 'choose' : 'none') }, ...list]} onChange={(next) => set(String(next))} />
                                    ) : (
                                        <Input id={id} dir='auto' inputMode={one.type === 'String' ? undefined : 'decimal'} maxLength={1000} value={(given[one.name] as string) ?? ''} onChange={({ target }) => set(one.type === 'String' ? target.value : target.value.replaceAll(/[^\d.-]/g, ''))} />
                                    )
                                }
                            </Field>
                        );
                    })}
                    {refused && <p className='botsx-note'>{t('play.refused')}</p>}
                    <Button type='submit' isLoading={busy} disabled={busy || !ready}>
                        {t('play.run')}
                    </Button>
                </form>
            )}
        </section>
    );
}

/** A form that the bot opened. */
function Form({ modal, busy, onClose, onSend }: { modal: NonNullable<World['modal']>; busy: boolean; onClose: () => void; onSend: (fields: Record<string, string>) => void }) {
    const { t } = useWords();
    const [given, setGiven] = useState<Record<string, string>>({});
    const fields = modal.components.flatMap((one) => (one.component ? [{ ...one.component, label: one.label }] : (one.components ?? []))).filter((one) => one.custom_id) as (NonNullable<Part['component']> & { label?: string })[];
    const ready = fields.every((one) => one.required === false || (given[one.custom_id!] ?? '').trim());
    const send = () => ready && !busy && onSend(Object.fromEntries(fields.map((one) => [one.custom_id!, given[one.custom_id!] ?? ''])));
    return (
        <Ask
            title={modal.title}
            busy={busy}
            onClose={onClose}
            footer={
                <div className='botsx-buttons'>
                    <Button isSecondary onClick={onClose}>
                        {t('cancel')}
                    </Button>
                    <Button disabled={!ready || busy} onClick={send}>
                        {t('play.send')}
                    </Button>
                </div>
            }
        >
            <h2 className='botsx-ask-title'>{modal.title}</h2>
            {fields.map((one) => {
                const set = (value: string) => setGiven({ ...given, [one.custom_id!]: value });
                return (
                    <Field key={one.custom_id} label={one.label ?? one.custom_id!}>
                        {(id) =>
                            one.style === 'Paragraph' ? (
                                <TextArea id={id} dir='auto' rows={4} maxLength={one.max_length} value={given[one.custom_id!] ?? ''} onChange={({ target }: { target: HTMLTextAreaElement }) => set(target.value)} />
                            ) : (
                                <Input id={id} dir='auto' maxLength={one.max_length} value={given[one.custom_id!] ?? ''} onChange={({ target }) => set(target.value)} />
                            )
                        }
                    </Field>
                );
            })}
        </Ask>
    );
}
