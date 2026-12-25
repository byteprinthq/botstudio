import { Button, http, PageHeading, ServerContentBlock, Spinner, toast, useNavigationBlocker } from '@pterodactyl/sdk';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useApi, useSend, useStudio, type Settings, type Studio } from './api';
import { Commands } from './Commands';
import { Data } from './Data';
import { Modules, type Draft } from './Modules';
import { needsOf } from './needs';
import { Head, Overview } from './Overview';
import { Messages } from './Own';
import { Pending, Tabs } from './parts';
import { Play } from './Play';
import { Setup, type Step } from './Setup';
import { useWords } from './words';

const TABS = ['overview', 'modules', 'commands', 'messages', 'play', 'data'] as const;
type Tab = (typeof TABS)[number];

export default function Page() {
    const { t, silent, dir } = useWords();
    const { data, error, refetch } = useStudio();
    if (silent) {
        return (
            <ServerContentBlock title=''>
                <Spinner size='large' centered />
            </ServerContentBlock>
        );
    }
    return (
        <ServerContentBlock title={t('title')}>
            <div dir={dir} className='botsx-page'>
                <PageHeading title={t('title')} description={t('about_page')} />
                {data ? <Inside data={data} /> : <Pending error={error} again={() => void refetch()} />}
            </div>
        </ServerContentBlock>
    );
}

function Inside({ data }: { data: Studio }) {
    const { t } = useWords();
    const { key, refresh } = useApi();
    const client = useQueryClient();
    const [tab, setTab] = useState<Tab>('overview');
    const [step, setStep] = useState<Step | null>(null);
    const [open, setOpen] = useState<string | null>(null);
    // What is being changed, and the version of the file it began from.
    const [edit, setEdit] = useState<{ settings: Settings; mark: string; stale?: boolean } | null>(null);
    const now = edit?.settings ?? data.settings;
    const changed = !!edit && JSON.stringify(edit.settings) !== JSON.stringify(data.settings);
    useNavigationBlocker(() => changed, { message: t('leave') });

    // Nothing of one's own was changed: the page goes along with what is on the server.
    useEffect(() => {
        if (edit && !changed) setEdit(null);
    }, [edit, changed]);

    const save = useSend<{ mark: string; settings: Settings; restarted: boolean }, boolean>(
        (restart, base) => http.put(`${base}/settings`, { ...edit!.settings, mark: edit!.mark, restart }),
        ({ mark, settings, restarted }) => {
            // Known at once: whoever goes on changing begins from what was just saved.
            client.setQueryData<Studio>(key, (before) => before && { ...before, settings, mark, broken: false });
            setEdit(null);
            toast.success(t(restarted ? 'saved_restarted' : 'saved'));
        },
    );
    const draft: Draft | null = now && {
        now,
        changed,
        open,
        show: setOpen,
        set: (settings) => setEdit({ ...edit, settings, mark: edit?.mark ?? data.mark ?? '' }),
    };
    // While somebody edits, the invite link already follows.
    const shown = changed && now ? { ...data, needs: needsOf(data.modules, now.modules) } : data;
    const more = changed && data.needs && shown.needs?.rights.some((one) => !data.needs!.rights.includes(one));

    return (
        <>
            <Head data={data} setup={setStep} />
            <Tabs all={TABS.map((id) => ({ id, name: t(`tab.${id}`) }))} now={tab} label={t('title')} onChange={setTab} />
            <div id='botsx-panel' role='tabpanel' aria-labelledby={`botsx-tab-${tab}`}>
                {tab === 'overview' && (
                    <Overview
                        data={data}
                        setup={setStep}
                        openModule={(id) => {
                            setOpen(id);
                            setTab('modules');
                        }}
                    />
                )}
                {tab === 'modules' && draft && <Modules data={shown} draft={draft} />}
                {tab === 'commands' && draft && <Commands data={shown} draft={draft} />}
                {tab === 'messages' && draft && <Messages data={shown} draft={draft} />}
                {!draft && ['modules', 'commands', 'messages'].includes(tab) && <p className='botsx-box'>{t('no_files')}</p>}
                {tab === 'play' && <Play data={data} changed={changed} />}
                {tab === 'data' && <Data data={data} />}
            </div>
            {changed && data.can.modules && (
                <div className='botsx-savebar roost-above botsx-in' role='region' aria-label={t('unsaved')}>
                    <div className='botsx-grow'>
                        <p>{t('unsaved')}</p>
                        {more && <p className='botsx-quiet'>{t('more_rights')}</p>}
                    </div>
                    <div className='botsx-buttons'>
                        <Button
                            isSecondary
                            disabled={save.isPending}
                            onClick={() => setEdit(null)}
                        >
                            {t('discard')}
                        </Button>
                        <Button isSecondary={data.state === 'running' && data.can.restart} isLoading={save.isPending && !save.variables} disabled={save.isPending || edit.stale} onClick={() => save.mutate(false, { onError: failed })}>
                            {t('save')}
                        </Button>
                        {data.state === 'running' && data.can.restart && (
                            <Button isLoading={save.isPending && save.variables} disabled={save.isPending || edit.stale} onClick={() => save.mutate(true, { onError: failed })}>
                                {t('save_restart')}
                            </Button>
                        )}
                    </div>
                </div>
            )}
            {step && (
                <Setup
                    data={data}
                    from={step}
                    onClose={() => {
                        setStep(null);
                        void refresh();
                    }}
                />
            )}
        </>
    );

    function failed(error: unknown) {
        // Somebody else saved in the meantime: this draft cannot be saved over theirs.
        if ((error as { response?: { status?: number } }).response?.status === 409) setEdit((before) => before && { ...before, stale: true });
    }
}
