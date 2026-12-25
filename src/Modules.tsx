import { Button, http, Input, Select, Switch, toast } from '@pterodactyl/sdk';
import { useSend, type Options, type Settings, type Studio } from './api';
import { Fields } from './Fields';
import { Dot, Empty, Field, Quiet } from './parts';
import { useWords } from './words';

export const LANGUAGES = { en: 'English', ar: 'العربية', de: 'Deutsch', fr: 'Français', es: 'Español', ru: 'Русский', 'zh-Hans': '简体中文' };

export interface Draft {
    now: Settings;
    changed: boolean;
    set: (next: Settings) => void;
    open: string | null;
    show: (id: string | null) => void;
}

export function Modules({ data, draft }: { data: Studio; draft: Draft }) {
    const { t } = useWords();
    if (!data.can.files || !data.settings) return <Empty title={t('no_files')} />;
    if (data.base?.kind !== 'ours') return <NoBase data={data} />;
    return draft.open ? <OneModule data={data} draft={draft} id={draft.open} /> : <All data={data} draft={draft} />;
}

function All({ data, draft }: { data: Studio; draft: Draft }) {
    const { t } = useWords();
    const { now, set, show } = draft;
    return (
        <div className='botsx-stack botsx-in'>
            {data.broken && <p className='botsx-note'>{t('broken')}</p>}
            <ul className='botsx-list'>
                {Object.keys(data.modules).filter((id) => !data.modules[id]!.hidden).map((id) => {
                    const on = now.modules[id]?.on === true;
                    const asleep = data.live?.asleep.find((one) => one.id === id);
                    return (
                        <li key={id} className='botsx-row'>
                            <div>
                                <p className='botsx-strong'>{t(`module.${id}`)}</p>
                                <Quiet>{t(`about.${id}`)}</Quiet>
                                {on && asleep && (
                                    <p className='botsx-state botsx-small'>
                                        <Dot tone='wait' />
                                        {t('asleep', { name: asleep.intents.map((one) => t(`intent.${one}`)).join(t('comma')) })}
                                    </p>
                                )}
                            </div>
                            <div className='botsx-buttons'>
                                <Button isSecondary onClick={() => show(id)}>
                                    {t('set_up')}
                                </Button>
                                <Switch aria-label={t(`module.${id}`)} checked={on} disabled={!data.can.modules} onChange={(next) => set({ ...now, modules: { ...now.modules, [id]: { ...now.modules[id], on: next } } })} />
                            </div>
                        </li>
                    );
                })}
            </ul>
            <section className='botsx-box'>
                <h2>{t('general')}</h2>
                <div className='botsx-columns'>
                    <Field label={t('language')} help={t('language_help')}>
                        {(id) => <Select id={id} value={now.language} options={Object.entries(LANGUAGES).map(([value, label]) => ({ value, label }))} onChange={(language) => set({ ...now, language: String(language) })} />}
                    </Field>
                    <Field label={t('mode')}>
                        {(id) => <Select id={id} value={now.status.mode} options={['online', 'idle', 'dnd', 'invisible'].map((value) => ({ value, label: t(`modes.${value}`) }))} onChange={(mode) => set({ ...now, status: { ...now.status, mode: String(mode) } })} />}
                    </Field>
                    <Field label={t('status')} help={t('status_help')}>
                        {(id) => <Input id={id} dir='auto' maxLength={128} value={now.status.text} onChange={({ target }) => set({ ...now, status: { ...now.status, text: target.value } })} />}
                    </Field>
                </div>
            </section>
        </div>
    );
}

function OneModule({ data, draft, id }: { data: Studio; draft: Draft; id: string }) {
    const { t, has } = useWords();
    const { now, set, show } = draft;
    const about = data.modules[id]!;
    const value: Options = now.modules[id] ?? {};
    const change = (next: Options) => set({ ...now, modules: { ...now.modules, [id]: next } });
    return (
        <div className='botsx-stack botsx-in'>
            <div>
                <Button isSecondary onClick={() => show(null)}>
                    {t('all_modules')}
                </Button>
            </div>
            <section className='botsx-box'>
                <div className='botsx-line'>
                    <div className='botsx-grow'>
                        <h2 className='botsx-ask-title'>{t(`module.${id}`)}</h2>
                        <Quiet>{t(`about.${id}`)}</Quiet>
                    </div>
                    <Switch aria-label={t(`module.${id}`)} checked={value.on === true} disabled={!data.can.modules} onChange={(on) => change({ ...value, on })} />
                </div>
                {has(`first.${id}`) && <p className='botsx-note'>{t(`first.${id}`)}</p>}
                <fieldset disabled={!data.can.modules} className='botsx-bare'>
                    <Fields key={id} name={id} fields={about.fields} value={value} live={data.live} onChange={(next) => change({ ...next, on: value.on ?? false })} />
                </fieldset>
                {about.commands && (
                    <Quiet>
                        {t('commands')} <bdi dir='ltr'>{about.commands.map((one) => `/${one}`).join('  ')}</bdi>
                    </Quiet>
                )}
            </section>
        </div>
    );
}

/** The server has no base, or the code of somebody's own. */
function NoBase({ data }: { data: Studio }) {
    const { t } = useWords();
    const put = useSend<{ aside: string[] }>(
        (_, base) => http.post(`${base}/base`),
        ({ aside }) => void toast.success(aside.length ? t('base.aside', { files: aside.join(t('comma')) }) : t('base.put')),
    );
    const kind = data.base?.kind ?? 'empty';
    return (
        <Empty title={t(`base.${kind}`)}>
            <Quiet>{t(data.base?.runs ? `base.${kind}_text` : 'base.image')}</Quiet>
            {data.base?.runs && data.can.modules && (
                <Button isLoading={put.isPending} onClick={() => put.mutate()}>
                    {t('base.button')}
                </Button>
            )}
        </Empty>
    );
}
