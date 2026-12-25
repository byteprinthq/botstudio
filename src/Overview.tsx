import { Button, http, httpErrorToHuman, toast } from '@pterodactyl/sdk';
import { useState, type ReactNode } from 'react';
import { inviteOf, useApi, useSend, type Studio } from './api';
import { Dot, Quiet } from './parts';
import { Face, Invite, type Step } from './Setup';
import { Check } from './Check';
import { useWords } from './words';

/** The bot, how it is doing, and what a person should do something about. */
export function Head({ data, setup }: { data: Studio; setup: (step: Step) => void }) {
    const { t } = useWords();
    const { power, refresh } = useApi();
    const [busy, setBusy] = useState('');
    const { state, bot, can, live, health } = data;
    const go = async (signal: 'start' | 'stop' | 'restart') => {
        setBusy(signal);
        try {
            await power(signal);
        } catch (error) {
            toast.error(httpErrorToHuman(error));
        }
        // The node needs a moment until it says the new state.
        setTimeout(() => (setBusy(''), void refresh()), 1200);
    };
    const tone = state === 'running' ? 'good' : state === 'starting' || state === 'stopping' ? 'wait' : state === 'offline' && health ? 'bad' : 'quiet';
    return (
        <section className='botsx-box'>
            <div className='botsx-line'>
                <div className='botsx-who botsx-grow'>
                    {bot && <Face bot={bot} />}
                    <div>
                        <h2 className='botsx-ask-title'>
                            <bdi>{bot?.name ?? t('unnamed')}</bdi>
                        </h2>
                        <p className='botsx-state botsx-small' role='status'>
                            <Dot tone={tone} />
                            {t(`state.${state ?? 'unknown'}`)}
                            {state === 'running' && live && !live.stopped && <span className='botsx-quiet'>{t('on_servers', { count: live.count })}</span>}
                        </p>
                    </div>
                </div>
                <div className='botsx-buttons'>
                    {can.setup && data.token && (
                        <Button isSecondary onClick={() => setup(bot ? 'profile' : 'token')}>
                            {t('change')}
                        </Button>
                    )}
                    {state === 'offline' && can.start && data.token && (
                        <Button isLoading={busy === 'start'} onClick={() => void go('start')}>
                            {t('start')}
                        </Button>
                    )}
                    {state === 'running' && can.restart && (
                        <Button isSecondary isLoading={busy === 'restart'} onClick={() => void go('restart')}>
                            {t('restart')}
                        </Button>
                    )}
                </div>
            </div>
            {!data.token && can.setup && (
                <div className='botsx-line'>
                    <p className='botsx-grow'>{t('no_token')}</p>
                    <Button onClick={() => setup('portal')}>{t('begin')}</Button>
                </div>
            )}
        </section>
    );
}

export function Overview({ data, setup, openModule }: { data: Studio; setup: (step: Step) => void; openModule: (id: string) => void }) {
    const { t, locale } = useWords();
    const { live, health, bot, needs, can } = data;
    const [leaks, setLeaks] = useState<{ found: string[]; all: boolean } | null>(null);
    const look = useSend<{ found: string[]; all: boolean }>((_, base) => http.post(`${base}/leaks`), setLeaks);
    const move = useSend((_, base) => http.post(`${base}/leaks/move`), () => {
        toast.success(t('leak.moved'));
        setLeaks((before) => before && { ...before, found: before.found.filter((one) => one !== '.env') });
    });
    const renew = useSend<{ aside: string[] }>((_, base) => http.post(`${base}/base`), ({ aside }) => void toast.success(aside.length ? t('base.kept', { files: aside.slice(0, 8).join(t('comma')) }) : t('base.renewed')));

    const notes: { key: string; bad?: boolean; text: ReactNode; end?: ReactNode }[] = [];
    if (health && data.state === 'offline') {
        notes.push({
            key: 'health',
            bad: true,
            text: (
                <>
                    {t(`health.${health.why}`)}
                    <code className='botsx-code' dir='ltr'>{health.line}</code>
                </>
            ),
            end: ['token', 'no_token'].includes(health.why) && can.setup && <Button onClick={() => setup('token')}>{t('new_token')}</Button>,
        });
    }
    if (data.twice) notes.push({ key: 'twice', bad: true, text: t('twice') });
    for (const one of live?.asleep ?? []) {
        notes.push({
            key: `asleep-${one.id}`,
            text: t('asleep_long', { module: t(`module.${one.id}`), name: one.intents.map((name) => t(`intent.${name}`)).join(t('comma')) }),
            end: (
                <a className='botsx-anchor' href={data.portal} target='_blank' rel='noopener noreferrer'>
                    {t('setup.portal')}
                </a>
            ),
        });
    }
    for (const one of live?.servers.filter((server) => server.missing.length) ?? []) {
        notes.push({ key: `rights-${one.id}`, text: t('missing', { server: one.name, rights: one.missing.map((right) => t(`right.${right}`)).join(t('comma')) }) });
    }
    if (data.base?.old && can.modules) {
        notes.push({ key: 'old', text: t('base.old'), end: <Button isSecondary isLoading={renew.isPending} onClick={() => renew.mutate()}>{t('base.renew')}</Button> });
    }
    const when = (at: number) => new Date(at).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });
    const on = Object.entries(data.settings?.modules ?? {}).filter(([id, one]) => one.on === true && !data.modules[id]?.hidden);

    return (
        <div className='botsx-stack botsx-in'>
            {notes.map((note) => (
                <div key={note.key} className='botsx-note botsx-line' data-bad={note.bad || undefined}>
                    <div className='botsx-grow'>{note.text}</div>
                    {note.end}
                </div>
            ))}
            <div className='botsx-halves'>
                <section className='botsx-box'>
                    <h2>{t('servers')}</h2>
                    {live?.servers.length ? (
                        <ul className='botsx-lines'>
                            {live.servers.slice(0, 20).map((one) => (
                                <li key={one.id}>
                                    <bdi>{one.name}</bdi>
                                    <span className='botsx-quiet'>{t('members', { count: one.members })}</span>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <Quiet>{t('no_servers')}</Quiet>
                    )}
                    {bot && needs && <Invite url={inviteOf(data.app, bot.id, needs.number)} order={!!data.needs?.rights.includes('AssignRoles')} />}
                </section>
                <section className='botsx-box'>
                    <h2>{t('modules_on')}</h2>
                    {on.length ? (
                        <div className='botsx-buttons'>
                            {on.map(([id]) => (
                                <Button key={id} isSecondary onClick={() => openModule(id)}>
                                    {t(`module.${id}`)}
                                </Button>
                            ))}
                        </div>
                    ) : (
                        <Quiet>{t('nothing_on')}</Quiet>
                    )}
                    {live && !live.stopped && (
                        <dl className='botsx-bill'>
                            <div>
                                <dt>{t('since')}</dt>
                                <dd>{when(live.began)}</dd>
                            </div>
                            <div>
                                <dt>{t('answers')}</dt>
                                <dd>{(live.numbers.answers ?? 0).toLocaleString(locale)}</dd>
                            </div>
                            <div>
                                <dt>{t('average')}</dt>
                                <dd>{live.numbers.answers ? t('ms', { count: live.numbers.average ?? 0 }) : t('nothing_yet')}</dd>
                            </div>
                        </dl>
                    )}
                </section>
            </div>
            <Check data={data} />
            {!!live?.errors.length && (
                <section className='botsx-box'>
                    <h2>{t('errors')}</h2>
                    <ul className='botsx-lines'>
                        {live.errors.map((one, at) => (
                            <li key={at}>
                                <div className='botsx-grow'>
                                    <p>
                                        {t(`error.${ERRORS.includes(one.kind) ? one.kind : 'code'}`)}
                                        {one.times > 1 && ` (${one.times})`}
                                    </p>
                                    <code className='botsx-code' dir='ltr'>
                                        {one.file && `${one.file}:${one.line} `}
                                        {one.text}
                                    </code>
                                </div>
                                <span className='botsx-quiet'>{when(one.at)}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
            {can.setup && can.files && (
                <section className='botsx-box'>
                    <h2>{t('leak.title')}</h2>
                    <Quiet>{t('leak.text')}</Quiet>
                    {leaks && (
                        <div role='status'>
                            {leaks.found.length ? (
                                <ul className='botsx-lines'>
                                    {leaks.found.map((path) => (
                                        <li key={path}>
                                            <div className='botsx-grow'>
                                                <bdi dir='ltr' className='botsx-strong'>
                                                    {path}
                                                </bdi>
                                                <Quiet>{t(path === '.env' ? 'leak.env' : 'leak.code')}</Quiet>
                                            </div>
                                            {path === '.env' && (
                                                <Button isLoading={move.isPending} onClick={() => move.mutate()}>
                                                    {t('leak.move')}
                                                </Button>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className='botsx-state'>
                                    <Dot tone='good' />
                                    {t(leaks.all ? 'leak.none' : 'leak.none_some')}
                                </p>
                            )}
                        </div>
                    )}
                    <Button isSecondary isLoading={look.isPending} onClick={() => look.mutate()}>
                        {t('leak.look')}
                    </Button>
                </section>
            )}
        </div>
    );
}
const ERRORS = ['permission', 'rank', 'yourself', 'slow', 'automod', 'late', 'gone', 'full', 'limit', 'away', 'refused', 'site', 'code'];

