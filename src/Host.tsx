import { Button, http, PageContentBlock, PageHeading, Spinner, toast, httpErrorToHuman } from '@pterodactyl/sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Dot, Pending, Quiet } from './parts';
import { useWords } from './words';

interface Hosted {
    eggs: { kind: 'javascript' | 'python'; name: string; egg: number | null; old: boolean; servers: number; limits: { memory: number; disk: number; cpu: number } }[];
    bots: number;
    near: string[];
}
const KEY = ['ext', 'botstudio', 'eggs'];
const URL = '/api/admin/extensions/botstudio/eggs';
/** Where each of them has its page for the owner. Apps and Alerts work on the server itself. */
const PAGES: Record<string, string> = { plans: '/panel/plans', shop: '/panel/shop', templates: '/panel/templates', alerts: '/panel/alerts' };

/** For the owner of the panel: offer bots for Zrzur. */
export default function Host() {
    const { t, silent, dir, locale } = useWords();
    const client = useQueryClient();
    const { data, error, refetch } = useQuery({ queryKey: KEY, queryFn: async () => (await http.get<Hosted>(URL)).data });
    const change = useMutation({
        mutationFn: async ({ kinds, renew }: { kinds: string[]; renew?: boolean }) => {
            let last: Hosted | undefined;
            for (const kind of kinds) last = (await (renew ? http.put<Hosted>(`${URL}/${kind}`) : http.post<Hosted>(`${URL}/${kind}`))).data;
            return last!;
        },
        onSuccess: (next, { renew }) => {
            client.setQueryData(KEY, next);
            toast.success(t(renew ? 'host.renewed' : 'host.added'));
        },
        onError: (problem) => {
            toast.error(httpErrorToHuman(problem));
            void refetch();
        },
    });
    if (silent) {
        return (
            <PageContentBlock title=''>
                <Spinner size='large' centered />
            </PageContentBlock>
        );
    }
    const missing = data?.eggs.filter((one) => one.egg === null).map((one) => one.kind) ?? [];
    const size = (value: number) => new Intl.NumberFormat(locale, { style: 'unit', unit: value >= 1024 ? 'gigabyte' : 'megabyte' }).format(value >= 1024 ? value / 1024 : value);
    return (
        <PageContentBlock title={t('title')}>
            <div dir={dir} className='botsx-page'>
                <PageHeading title={t('title')} description={t('host.about')} />
                {!data ? (
                    <Pending error={error} again={() => void refetch()} />
                ) : (
                    <div className='botsx-stack botsx-in'>
                        <section className='botsx-box'>
                            <div className='botsx-line'>
                                <div className='botsx-grow'>
                                    <h2>{t('host.eggs')}</h2>
                                    <Quiet>{t('host.eggs_text')}</Quiet>
                                </div>
                                {!!missing.length && (
                                    <Button isLoading={change.isPending} disabled={change.isPending} onClick={() => change.mutate({ kinds: missing })}>
                                        {t(missing.length === data.eggs.length ? 'host.add_both' : 'host.add')}
                                    </Button>
                                )}
                            </div>
                            <ul className='botsx-lines'>
                                {data.eggs.map((one) => (
                                    <li key={one.kind}>
                                        <div className='botsx-grow'>
                                            {one.egg === null ? (
                                                <bdi className='botsx-strong'>{one.name}</bdi>
                                            ) : (
                                                <a className='botsx-anchor botsx-strong' href={`/panel/eggs/${one.egg}`}>
                                                    <bdi>{one.name}</bdi>
                                                </a>
                                            )}
                                            <Quiet>{t(`host.${one.kind}`)}</Quiet>
                                            {one.old && <Quiet>{t('host.old')}</Quiet>}
                                        </div>
                                        <span className='botsx-state botsx-small'>
                                            <Dot tone={one.egg === null ? 'quiet' : 'good'} />
                                            {one.egg === null ? t('host.missing') : t('host.servers', { count: one.servers })}
                                        </span>
                                        {one.old && (
                                            <Button isSecondary disabled={change.isPending} onClick={() => change.mutate({ kinds: [one.kind], renew: true })}>
                                                {t('host.renew')}
                                            </Button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </section>
                        <section className='botsx-box'>
                            <h2>{t('host.limits')}</h2>
                            <Quiet>{t('host.limits_text')}</Quiet>
                            <div className='botsx-scroll'>
                                <table className='botsx-limits'>
                                    <thead>
                                        <tr>
                                            <th scope='col'>{t('host.egg')}</th>
                                            <th scope='col'>{t('host.memory')}</th>
                                            <th scope='col'>{t('host.disk')}</th>
                                            <th scope='col'>{t('host.cpu')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {data.eggs.map((one) => (
                                            <tr key={one.kind}>
                                                <th scope='row'>
                                                    <bdi>{one.name}</bdi>
                                                </th>
                                                <td>{size(one.limits.memory)}</td>
                                                <td>{size(one.limits.disk)}</td>
                                                <td>{new Intl.NumberFormat(locale, { style: 'percent' }).format(one.limits.cpu / 100)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                        {!!data.near.length && (
                            <section className='botsx-box'>
                                <h2>{t('host.near')}</h2>
                                <ul className='botsx-lines'>
                                    {data.near.map((id) => (
                                        <li key={id}>
                                            <p className='botsx-grow'>{t(`near.${id}`)}</p>
                                            {PAGES[id] && (
                                                <a className='botsx-anchor' href={PAGES[id]}>
                                                    {t('open')}
                                                </a>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}
                        <Quiet>{t('host.bots', { count: data.bots })}</Quiet>
                    </div>
                )}
            </div>
        </PageContentBlock>
    );
}
