import { Button, CopyOnClick, http } from '@pterodactyl/sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useApi, useSend, type Studio } from './api';
import type { Draft } from './Modules';
import { Own } from './Own';
import { Ask, Dot, Empty, Pending, Quiet } from './parts';
import { useWords } from './words';

interface Line {
    name: string;
    type: string;
    from: string;
    about: string;
    options: number;
    rights: boolean;
    state: 'same' | 'changed' | 'new' | 'gone';
}
interface All {
    known: boolean;
    mark: string | null;
    lines: Line[];
}

export function Commands({ data, draft }: { data: Studio; draft: Draft }) {
    const { t } = useWords();
    if (!data.can.files || !data.settings) return <Empty title={t('no_files')} />;
    if (data.base?.kind !== 'ours') return <Empty title={t('needs_base')} />;
    return (
        <div className='botsx-stack botsx-in'>
            <Own data={data} draft={draft} list='commands' />
            {data.can.modules && <Known data={data} />}
            {data.can.modules && <Examples />}
        </div>
    );
}

/** What the bot has, against what Zrzur knows. */
function Known({ data }: { data: Studio }) {
    const { t, has } = useWords();
    const { base, key } = useApi();
    const client = useQueryClient();
    const [sure, setSure] = useState(false);
    const place = [...key, 'commands', data.live?.began];
    const { data: all, error, refetch } = useQuery({ queryKey: place, queryFn: async () => (await http.get<All>(`${base}/commands`)).data, staleTime: 60_000, retry: false });
    const publish = useSend<All>(
        (_, to) => http.post(`${to}/commands`, { mark: all!.mark }),
        (next) => {
            client.setQueryData(place, next);
            setSure(false);
        },
    );
    if (!all) return <Pending error={error} again={() => void refetch()} />;
    const different = all.lines.filter((one) => one.state !== 'same');
    return (
        <section className='botsx-box'>
            <div className='botsx-line'>
                <div className='botsx-grow'>
                    <h2>{t('known.title')}</h2>
                    <Quiet>{t(!all.known ? 'known.no_token' : !all.lines.length ? 'known.none' : different.length ? 'known.different' : 'known.same')}</Quiet>
                </div>
                <div className='botsx-buttons'>
                    <Button isSecondary onClick={() => void refetch()}>
                        {t('look_again')}
                    </Button>
                    {all.known && all.mark && !!different.length && <Button onClick={() => setSure(true)}>{t('known.publish')}</Button>}
                </div>
            </div>
            {!!all.lines.length && (
                <ul className='botsx-lines'>
                    {all.lines.map((one) => (
                        <li key={`${one.type}:${one.name}`}>
                            <div className='botsx-grow'>
                                <bdi className='botsx-strong'>{one.type === 'ChatInput' ? `/${one.name}` : one.name}</bdi>
                                <p className='botsx-quiet'>
                                    <bdi>{one.about}</bdi>
                                </p>
                            </div>
                            <span className='botsx-quiet'>{one.from && (one.from === 'own' ? t('known.from_page') : has(`module.${one.from}`) ? t(`module.${one.from}`) : <bdi dir='ltr'>commands/{one.from}.js</bdi>)}</span>
                            {all.known && (
                                <span className='botsx-state botsx-small'>
                                    <Dot tone={one.state === 'same' ? 'good' : 'wait'} />
                                    {t(`known.${one.state === 'same' ? 'is_same' : `is_${one.state}`}`)}
                                </span>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            {sure && (
                <Ask
                    title={t('known.publish')}
                    busy={publish.isPending}
                    onClose={() => setSure(false)}
                    footer={
                        <div className='botsx-buttons'>
                            <Button isSecondary onClick={() => setSure(false)}>
                                {t('cancel')}
                            </Button>
                            <Button disabled={publish.isPending} onClick={() => publish.mutate()}>
                                {t('known.publish')}
                            </Button>
                        </div>
                    }
                >
                    <h2 className='botsx-ask-title'>{t('known.ask')}</h2>
                    <Quiet>{t('known.ask_text')}</Quiet>
                    <ul className='botsx-lines'>
                        {different.map((one) => (
                            <li key={`${one.type}:${one.name}`}>
                                <bdi className='botsx-strong'>{one.type === 'ChatInput' ? `/${one.name}` : one.name}</bdi>
                                <span className='botsx-quiet'>{t(`known.will_${one.state}`)}</span>
                            </li>
                        ))}
                    </ul>
                </Ask>
            )}
        </section>
    );
}

function Examples() {
    const { t } = useWords();
    const { base, key } = useApi();
    const client = useQueryClient();
    const place = [...key, 'examples'];
    const { data } = useQuery({ queryKey: place, queryFn: async () => (await http.get<{ examples: { id: string; code: string; there: boolean }[] }>(`${base}/examples`)).data.examples, staleTime: 60_000, retry: false });
    const take = useSend<{ path: string }, string>(
        (id, to) => http.post(`${to}/examples`, { id }),
        () => void client.invalidateQueries({ queryKey: place }),
    );
    if (!data) return null;
    return (
        <section className='botsx-box'>
            <h2>{t('examples')}</h2>
            <Quiet>{t('examples_text')}</Quiet>
            {data.map((one) => (
                <details key={one.id} className='botsx-fold'>
                    <summary>
                        <span className='botsx-strong'>{t(`example.${one.id}`)}</span>
                    </summary>
                    <div>
                        <pre className='botsx-pre' dir='ltr' tabIndex={0}>
                            {one.code}
                        </pre>
                        <div className='botsx-buttons'>
                            <CopyOnClick text={one.code} showInNotification={false}>
                                <Button type='button' isSecondary>
                                    {t('copy')}
                                </Button>
                            </CopyOnClick>
                            <Button isSecondary disabled={one.there || take.isPending} onClick={() => take.mutate(one.id)}>
                                {t(one.there ? 'example_there' : 'example_take')}
                            </Button>
                        </div>
                        {one.there && <Quiet>{t('example_next', { path: `commands/${one.id}.js` })}</Quiet>}
                    </div>
                </details>
            ))}
        </section>
    );
}
