import { Button, Input, NumberInput, Select, Switch, TextArea } from '@pterodactyl/sdk';
import { createContext, useContext, useId, useState } from 'react';
import type { FieldAbout, Live, Options, Value } from './api';
import { seen } from './needs';
import { Field, Quiet } from './parts';
import { useWords } from './words';

/** What Zrzur allows for the name of a command. */
export const slug = (text: string) => text.toLowerCase().replaceAll(/\s+/g, '-').replaceAll(/[^-_\p{L}\p{N}]/gu, '').slice(0, 32);
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (one) => one.toString(16).padStart(2, '0')).join('');
export const blank = (fields: Record<string, FieldAbout>): Options => Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.default]));

interface Of {
    /** Where its words stand: "welcome_text". */
    name: string;
    about: FieldAbout;
    value: Value;
    live: Live | null;
    onChange: (value: Value) => void;
}

/** Messages and forms of the page itself, for buttons and commands that open one. */
const Lists = createContext<Options>({});

/** Every field of a part, in the order of modules.json. */
export function Fields({ name, fields, value, live, lists, onChange }: { name: string; fields: Record<string, FieldAbout>; value: Options; live: Live | null; lists?: Options; onChange: (value: Options) => void }) {
    const outer = useContext(Lists);
    return (
        <Lists value={lists ?? outer}>
        <div className='botsx-fields'>
            {Object.entries(fields)
                .filter(([, about]) => seen(about, fields, value))
                .map(([key, about]) => (
                    <div key={key} data-full={['switch', 'long', 'list', 'rooms'].includes(about.kind) || undefined}>
                        <One name={`${name}_${key}`} about={about} value={value[key] ?? about.default} live={live} onChange={(next) => onChange({ ...value, [key]: next })} />
                    </div>
                ))}
        </div>
        </Lists>
    );
}

function One({ name, about, value, live, onChange }: Of) {
    const { t, has } = useWords();
    const lists = useContext(Lists);
    const label = t(`field.${name}`);
    const help = [has(`help.${name}`) && t(`help.${name}`), about.names && t('names', { names: about.names.map((one) => `{${one}}`).join(' ') })].filter(Boolean).join(' ') || undefined;
    switch (about.kind) {
        case 'switch':
            return <Switch label={label} description={help} checked={value === true} onChange={onChange} />;
        case 'number':
            return (
                <Field label={label} help={help}>
                    {(id) => <NumberInput id={id} min={about.min} max={about.max} value={value as number} onValueChange={(next) => onChange(next ?? about.min ?? 0)} />}
                </Field>
            );
        case 'choice':
            return (
                <Field label={label} help={help}>
                    {(id) => <Select id={id} value={value as string | number} options={about.choices!.map((one) => ({ value: one, label: t(`choice.${name}_${one}`) }))} onChange={onChange} />}
                </Field>
            );
        case 'colour':
            return (
                <Field label={label} help={help}>
                    {(id) => <input id={id} type='color' className='botsx-colour' value={value as string} onChange={({ target }) => onChange(target.value)} />}
                </Field>
            );
        case 'long':
            return (
                <Field label={label} help={help}>
                    {(id) => <TextArea id={id} dir='auto' rows={3} maxLength={about.max} value={value as string} onChange={({ target }: { target: HTMLTextAreaElement }) => onChange(target.value)} />}
                </Field>
            );
        case 'slug':
            return (
                <Field label={label} help={help}>
                    {(id) => <Input id={id} dir='auto' maxLength={about.max} value={value as string} onChange={({ target }) => onChange(slug(target.value))} />}
                </Field>
            );
        case 'pick': {
            const rows = (lists[about.of!] ?? []) as Options[];
            const gone = value && !rows.some((row) => row.id === value) ? [{ value: value as string, label: t('gone', { id: value as string }) }] : [];
            return (
                <Field label={label} help={rows.length ? help : t(`pick_none.${about.of}`)}>
                    {(id) => <Select id={id} value={value as string} options={[{ value: '', label: t('choose') }, ...rows.map((row) => ({ value: row.id as string, label: row.name as string })), ...gone]} onChange={(next) => onChange(String(next))} />}
                </Field>
            );
        }
        case 'text':
        case 'url':
            return (
                <Field label={label} help={help}>
                    {(id) => <Input id={id} dir={about.kind === 'url' ? 'ltr' : 'auto'} maxLength={about.max} value={value as string} onChange={({ target }) => onChange(target.value)} />}
                </Field>
            );
        case 'words':
            return <Words label={label} help={help} most={about.max ?? 20} value={value as string[]} onChange={onChange} />;
        case 'room':
        case 'role':
        case 'group':
        case 'rooms':
            return <Place label={label} help={help} about={about} value={value} live={live} onChange={onChange} />;
        case 'list':
            return <Rows name={name} about={about} value={value as Options[]} live={live} onChange={onChange} label={label} help={help} />;
    }
}

/** A room, a role or a group, by its name as the bot last saw it. Before the bot was ever online its id can be written. */
function Place({ label, help, about, value, live, onChange }: Omit<Of, 'name'> & { label: string; help?: string }) {
    const { t } = useWords();
    const several = about.kind === 'rooms';
    const all = (live?.servers ?? []).flatMap((server) =>
        (about.kind === 'role' ? server.roles : about.kind === 'group' ? server.groups : server.rooms).map((one) => ({
            value: one.id,
            label: live!.servers.length > 1 ? `${one.name} (${server.name})` : one.name,
            // A role above the bot cannot be given by it.
            disabled: about.kind === 'role' && !about.any && 'can' in one && !one.can,
        })),
    );
    const chosen = several ? (value as string[]) : value ? [value as string] : [];
    const gone = chosen.filter((id) => !all.some((one) => one.value === id));
    const options = [...all, ...gone.map((id) => ({ value: id, label: all.length ? t('gone', { id: id.slice(-6) }) : id, disabled: false }))];
    if (!all.length && !several) {
        return (
            <Field label={label} help={[help, t('no_names')].filter(Boolean).join(' ')}>
                {(id) => <Input id={id} dir='ltr' maxLength={26} value={value as string} onChange={({ target }) => onChange(target.value.trim().toUpperCase())} />}
            </Field>
        );
    }
    return (
        <Field label={label} help={help}>
            {(id) =>
                several ? (
                    <Select multiple id={id} value={chosen} options={options} placeholder={t('none')} emptyMessage={t('no_names')} onChange={(next) => onChange(next.map(String).slice(0, about.max))} />
                ) : (
                    <Select id={id} value={(value as string) || ''} options={[{ value: '', label: t(about.must ? 'choose' : 'none') }, ...options]} onChange={(next) => onChange(String(next))} />
                )
            }
        </Field>
    );
}

/** Words with commas between them. */
function Words({ label, help, most, value, onChange }: { label: string; help?: string; most: number; value: string[]; onChange: (value: string[]) => void }) {
    // What is typed stays as typed; the list behind it follows.
    const [text, setText] = useState(value.join(', '));
    return (
        <Field label={label} help={help}>
            {(id) => (
                <Input
                    id={id}
                    dir='auto'
                    value={text}
                    onChange={({ target }) => {
                        setText(target.value);
                        onChange(target.value.split(/[,،]/).map((one) => one.trim()).filter(Boolean).slice(0, most));
                    }}
                />
            )}
        </Field>
    );
}

function Rows({ name, about, value, live, onChange, label, help }: Omit<Of, 'value'> & { value: Options[]; label: string; help?: string }) {
    const { t } = useWords();
    const id = useId();
    // The place of a row is no name for it once rows can be taken away: each gets one of its own.
    const [keys, setKeys] = useState(() => value.map((_, at) => `r${at}`));
    const [next, setNext] = useState(value.length);
    const add = () => {
        onChange([...value, { ...(about.id && { id: newId() }), ...blank(about.fields!) }]);
        setKeys([...keys, `r${next}`]);
        setNext(next + 1);
    };
    return (
        <section aria-labelledby={id} className='botsx-stack'>
            <div>
                <h3 id={id} className='botsx-strong'>
                    {label}
                </h3>
                {help && <Quiet>{help}</Quiet>}
            </div>
            {value.map((row, at) => (
                <div key={keys[at] ?? at} className='botsx-entry botsx-in' role='group' aria-label={`${label} ${at + 1}`}>
                    <Fields name={name} fields={about.fields!} value={row} live={live} onChange={(changed) => onChange(value.map((one, place) => (place === at ? changed : one)))} />
                    <div>
                        <Button
                            type='button'
                            isSecondary
                            onClick={() => {
                                onChange(value.filter((_, place) => place !== at));
                                setKeys(keys.filter((_, place) => place !== at));
                            }}
                        >
                            {t('remove')}
                        </Button>
                    </div>
                </div>
            ))}
            {value.length < (about.max ?? 25) && (
                <div>
                    <Button type='button' isSecondary onClick={add}>
                        {t(`add.${name}`)}
                    </Button>
                </div>
            )}
        </section>
    );
}
