import { Button, CopyOnClick, http, httpErrorToHuman, Input, toast } from '@pterodactyl/sdk';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { inviteOf, useApi, useSend, type BotIs, type Studio } from './api';
import { Ask, Choices, Dot, Field, Quiet, Wrong } from './parts';
import { useWords } from './words';

const STEPS = ['portal', 'token', 'profile', 'invite', 'start'] as const;
export type Step = (typeof STEPS)[number];

/** From nothing to a bot that is online: one card, one thing at a time. */
export function Setup({ data, from, onClose }: { data: Studio; from: Step; onClose: () => void }) {
    const { t } = useWords();
    const [step, setStep] = useState<Step>(from);
    const [have, setHave] = useState<'yes' | 'no' | null>(null);
    const [token, setToken] = useState('');
    const [wrong, setWrong] = useState('');
    const [name, setName] = useState(data.bot?.name ?? '');
    const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
    const [starting, setStarting] = useState(false);
    const pick = useRef<HTMLInputElement>(null);
    const { power, refresh } = useApi();
    const { bot } = data;
    const at = STEPS.indexOf(step);

    useEffect(() => () => void (picture && URL.revokeObjectURL(picture.url)), [picture]);

    const check = useSend<{ bot: BotIs }, string>(
        (value, base) => http.put(`${base}/token`, { token: value }),
        ({ bot: is }) => {
            // It is kept by the panel now and has no business in this page any more.
            setToken('');
            setName(is.name);
            setStep('profile');
        },
    );
    const profile = useSend<{ bot: BotIs }, void>(
        (_, base) => {
            const form = new FormData();
            if (name.trim() !== bot?.name) form.append('name', name.trim());
            if (picture) form.append('picture', picture.file);
            return http.post(`${base}/profile`, form);
        },
        () => {
            setPicture(null);
            setStep('invite');
        },
    );
    const changed = !!picture || name.trim() !== (bot?.name ?? '');
    const start = async () => {
        setStarting(true);
        try {
            await power(data.state === 'offline' ? 'start' : 'restart');
            setTimeout(() => void refresh(), 1500);
        } catch (error) {
            setStarting(false);
            toast.error(httpErrorToHuman(error));
        }
    };
    const next = (event: FormEvent) => {
        event.preventDefault();
        if (step === 'portal') setStep('token');
        else if (step === 'token') {
            setWrong('');
            check.mutate(token.trim(), { onError: (error) => setWrong(httpErrorToHuman(error)) });
        } else if (step === 'profile') changed ? profile.mutate() : setStep('invite');
        else if (step === 'invite') setStep('start');
        else if (online) onClose();
        else void start();
    };
    const online = data.state === 'running';
    const failed = starting && data.state === 'offline' && data.health;
    const busy = check.isPending || profile.isPending || (starting && !online && !failed);
    const invite = bot && data.needs ? inviteOf(data.app, bot.id, data.needs.number) : '';
    const may = step === 'portal' ? have !== null : step === 'token' ? token.trim() !== '' : step === 'profile' ? name.trim().length >= 2 : true;
    const label = step === 'token' ? 'setup.check' : step === 'profile' && changed ? 'setup.save' : step === 'start' ? (online ? 'setup.done' : data.state === 'offline' ? 'setup.start' : 'setup.restart') : 'setup.next';

    return (
        <Ask
            title={t('setup.title')}
            onClose={onClose}
            busy={check.isPending || profile.isPending}
            kept
            wide
            footer={
                <div className='botsx-ends'>
                    <div>
                        {at > 0 && !online && (
                            <Button type='button' isSecondary disabled={busy} onClick={() => setStep(STEPS[at - 1]!)}>
                                {t('setup.back')}
                            </Button>
                        )}
                    </div>
                    <div className='botsx-buttons'>
                        <Button type='button' isSecondary onClick={onClose}>
                            {t(at > 1 ? 'setup.later' : 'cancel')}
                        </Button>
                        <Button type='submit' form='botsx-setup' isLoading={busy} disabled={!may || busy || (step === 'start' && !online && !data.can.start)}>
                            {t(label)}
                        </Button>
                    </div>
                </div>
            }
        >
            <ol className='botsx-steps' aria-label={t('setup.steps')}>
                {STEPS.map((one, number) => (
                    <li key={one} aria-current={one === step ? 'step' : undefined} data-done={number < at || undefined}>
                        {t(`setup.step_${one}`)}
                    </li>
                ))}
            </ol>
            <form id='botsx-setup' key={step} className='botsx-stack botsx-in' onSubmit={next} noValidate>
                <div>
                    <h2 className='botsx-ask-title'>{t(step === 'start' && online ? 'setup.online' : `setup.ask_${step}`)}</h2>
                    <Quiet>{t(step === 'start' && online ? 'setup.online_text' : `setup.text_${step}`)}</Quiet>
                </div>
                {step === 'portal' && (
                    <>
                        <Choices
                            label={t('setup.have')}
                            all={[
                                { id: 'yes', name: t('setup.have_yes') },
                                { id: 'no', name: t('setup.have_no') },
                            ]}
                            now={have}
                            onChange={setHave}
                        />
                        {have === 'no' && (
                            <ol className='botsx-how botsx-in'>
                                <li>
                                    {t('setup.how_1')}{' '}
                                    <a className='botsx-anchor' href={data.portal} target='_blank' rel='noopener noreferrer'>
                                        {t('setup.portal')}
                                    </a>
                                </li>
                                <li>{t('setup.how_2')}</li>
                                <li>{t('setup.how_3')}</li>
                            </ol>
                        )}
                    </>
                )}
                {step === 'token' && (
                    <Field label={t('setup.token')} help={t('setup.token_help')} error={wrong}>
                        {(id) => <Input id={id} type='password' dir='ltr' autoFocus autoComplete='off' spellCheck={false} maxLength={300} value={token} onChange={({ target }) => (setWrong(''), setToken(target.value))} />}
                    </Field>
                )}
                {step === 'profile' && (
                    <div className='botsx-profile'>
                        <Face bot={bot} url={picture?.url} />
                        <div className='botsx-fields'>
                            <Field label={t('setup.name')}>{(id) => <Input id={id} dir='auto' maxLength={32} value={name} onChange={({ target }) => setName(target.value)} />}</Field>
                            <input
                                ref={pick}
                                type='file'
                                hidden
                                accept='image/png,image/jpeg,image/webp,image/gif'
                                onChange={({ target }) => {
                                    const file = target.files?.[0];
                                    if (file && file.size > 4 * 1024 * 1024) toast.error(t('setup.picture_large'));
                                    else if (file) setPicture({ file, url: URL.createObjectURL(file) });
                                    target.value = '';
                                }}
                            />
                            <div>
                                <Button type='button' isSecondary onClick={() => pick.current?.click()}>
                                    {t('setup.picture')}
                                </Button>
                            </div>
                        </div>
                    </div>
                )}
                {step === 'invite' && (
                    <>
                        <Invite url={invite} order={!!data.needs?.rights.includes('AssignRoles')} />
                        {!!data.needs?.rights.length && <Quiet>{t('setup.rights', { rights: data.needs.rights.map((one) => t(`right.${one}`)).join(t('comma')) })}</Quiet>}
                        {data.needs?.intents.map((one) => (
                            <p key={one} className='botsx-note'>
                                {t('setup.intent', { name: t(`intent.${one}`) })}
                            </p>
                        ))}
                    </>
                )}
                {step === 'start' && (
                    <div role='status' className='botsx-line botsx-box'>
                        <span className='botsx-state'>
                            <Dot tone={online ? 'good' : failed ? 'bad' : starting ? 'wait' : 'quiet'} />
                            <bdi>{bot?.name ?? t('title')}</bdi>
                        </span>
                        <span className='botsx-quiet'>{t(`state.${data.state ?? 'unknown'}`)}</span>
                    </div>
                )}
                {step === 'start' && failed && <Wrong>{t(`health.${failed.why}`)}</Wrong>}
            </form>
        </Ask>
    );
}

/** The picture of the bot, or the first letter of its name. */
export const Face = ({ bot, url }: { bot: BotIs | null; url?: string }) =>
    url || bot?.avatar ? (
        <img className='botsx-face' src={url ?? bot?.avatar ?? ''} alt='' />
    ) : (
        <span className='botsx-face' aria-hidden>
            {[...(bot?.name ?? '?')][0]?.toLocaleUpperCase()}
        </span>
    );

export function Invite({ url, order }: { url: string; order: boolean }) {
    const { t } = useWords();
    return (
        <div className='botsx-invite'>
            <bdi dir='ltr'>{url}</bdi>
            <div className='botsx-buttons'>
                <CopyOnClick text={url} showInNotification={false}>
                    <Button type='button' isSecondary>
                        {t('copy')}
                    </Button>
                </CopyOnClick>
                <a className='botsx-anchor' href={url} target='_blank' rel='noopener noreferrer'>
                    {t('open')}
                </a>
            </div>
            {order && <p className='botsx-note'>{t('setup.order')}</p>}
        </div>
    );
}
