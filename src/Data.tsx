import { Button, CopyOnClick, http } from '@pterodactyl/sdk';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useApi, type Studio } from './api';
import { Empty, Pending, Quiet } from './parts';
import { useWords } from './words';

/** What the bot remembers: its files in data/. */
export function Data({ data }: { data: Studio }) {
    const { t, has, locale } = useWords();
    const { base, key } = useApi();
    const [open, setOpen] = useState<string | null>(null);
    const may = data.can.files && data.can.modules;
    const { data: files, error, refetch } = useQuery({ queryKey: [...key, 'data'], queryFn: async () => (await http.get<{ files: { name: string; size: number; time: number }[] }>(`${base}/data`)).data.files, enabled: may, retry: false });
    if (!may) return <Empty title={t('no_files')} />;
    if (!files) return <Pending error={error} again={() => void refetch()} />;
    if (!files.length) return <Empty title={t('data.none')} />;
    const size = (bytes: number) => new Intl.NumberFormat(locale, { style: 'unit', unit: bytes < 1024 ? 'byte' : 'kilobyte', maximumFractionDigits: 1 }).format(bytes < 1024 ? bytes : bytes / 1024);
    return (
        <section className='botsx-box botsx-in'>
            <h2>{t('data.title')}</h2>
            <Quiet>{t('data.text')}</Quiet>
            <ul className='botsx-lines'>
                {files.map((one) => {
                    const id = one.name.slice(0, -5).replace('.', '_');
                    return (
                        <li key={one.name}>
                            <div className='botsx-grow'>
                                <bdi className='botsx-strong' dir='ltr'>
                                    {one.name}
                                </bdi>
                                <p className='botsx-quiet'>{has(`data.${id}`) ? t(`data.${id}`) : has(`module.${id}`) ? t(`module.${id}`) : ''}</p>
                            </div>
                            <span className='botsx-quiet'>{size(one.size)}</span>
                            <Button isSecondary aria-expanded={open === one.name} onClick={() => setOpen(open === one.name ? null : one.name)}>
                                {t(open === one.name ? 'close' : 'data.show')}
                            </Button>
                            {open === one.name && <File name={one.name} />}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

function File({ name }: { name: string }) {
    const { t } = useWords();
    const { base, key } = useApi();
    const { data, error, refetch } = useQuery({ queryKey: [...key, 'data', name], queryFn: async () => (await http.get<{ text: string }>(`${base}/data/${encodeURIComponent(name)}`)).data.text, retry: false, staleTime: 0 });
    if (data === undefined) return <Pending error={error} again={() => void refetch()} />;
    let text = data;
    try {
        text = JSON.stringify(JSON.parse(data), null, 4);
    } catch {
        // Shown as it is.
    }
    const save = () => {
        const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
        Object.assign(document.createElement('a'), { href: url, download: name }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    return (
        <div className='botsx-whole'>
            <pre className='botsx-pre' dir='ltr' tabIndex={0}>
                {text.length > 60_000 ? `${text.slice(0, 60_000)}\n...` : text}
            </pre>
            <div className='botsx-buttons'>
                <CopyOnClick text={text} showInNotification={false}>
                    <Button type='button' isSecondary>
                        {t('copy')}
                    </Button>
                </CopyOnClick>
                <Button isSecondary onClick={save}>
                    {t('data.save')}
                </Button>
            </div>
        </div>
    );
}
