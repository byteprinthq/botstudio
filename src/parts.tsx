import { Button, Dialog, httpErrorToHuman, Spinner, useNavigationBlocker } from '@pterodactyl/sdk';
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useWords } from './words';

type Tone = 'good' | 'wait' | 'bad' | 'quiet';
export const Dot = ({ tone }: { tone: Tone }) => <span aria-hidden className='botsx-dot' data-tone={tone} />;
export const Quiet = ({ children, id }: { children: ReactNode; id?: string }) => (
    <p id={id} className='botsx-quiet'>
        {children}
    </p>
);
export const Wrong = ({ children }: { children: ReactNode }) =>
    children ? (
        <p role='alert' className='botsx-wrong'>
            {children}
        </p>
    ) : null;

/** Loading, or what went wrong with a way to try again. */
export function Pending({ error, again }: { error: unknown; again: () => void }) {
    const { t } = useWords();
    return error ? (
        <div role='alert' className='botsx-box botsx-line'>
            <p>{httpErrorToHuman(error)}</p>
            <Button onClick={again}>{t('again')}</Button>
        </div>
    ) : (
        <div className='botsx-wait'>
            <Spinner centered />
        </div>
    );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
    return (
        <div className='botsx-box botsx-empty'>
            <p className='botsx-strong'>{title}</p>
            {children}
        </div>
    );
}

/** A dialog that runs the way its words run. */
export function Ask({ title, onClose, busy, children, footer, wide, kept }: { title: string; onClose: () => void; busy?: boolean; children: ReactNode; footer: ReactNode; wide?: boolean; kept?: boolean }) {
    const { dir, t } = useWords();
    const typed = useRef(new Map<HTMLInputElement | HTMLTextAreaElement, string>());
    const [leaving, setLeaving] = useState<((yes: boolean) => void) | null>(null);
    // Escape, the sign above and the browser's way back do not throw away what somebody wrote. `kept`: it is remembered anyway.
    // `busy`: it is being sent, and going on to the next page is then the end of it, not a loss.
    const wrote = () => !kept && !busy && [...typed.current].some(([field, before]) => field.value !== before && field.value.trim() !== '');
    const question = () => new Promise<boolean>((answer) => setLeaving(() => answer));
    const decide = (yes: boolean) => {
        leaving?.(yes);
        setLeaving(null);
    };
    useNavigationBlocker(wrote, { message: t('leave'), confirm: question });
    const close = async () => {
        if (leaving) return decide(false);
        if (!wrote() || (await question())) onClose();
    };
    return (
        <Dialog
            open
            onClose={() => void close()}
            preventExternalClose={busy}
            title={
                <span dir={dir} className='botsx-title'>
                    {title}
                </span>
            }
        >
            <div
                dir={dir}
                className='botsx-ask'
                data-wide={wide || undefined}
                onInputCapture={({ target }) => {
                    if ((target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && !['checkbox', 'radio', 'file'].includes(target.type))) && !typed.current.has(target)) {
                        typed.current.set(target, target.defaultValue);
                    }
                }}
            >
                {children}
            </div>
            <Dialog.Footer>
                {leaving ? (
                    <div dir={dir} className='botsx-leave' role='alert'>
                        <p>{t('leave')}</p>
                        <div className='botsx-buttons'>
                            <Button isSecondary onClick={() => decide(true)}>
                                {t('leave_yes')}
                            </Button>
                            <Button onClick={() => decide(false)}>{t('leave_no')}</Button>
                        </div>
                    </div>
                ) : (
                    footer
                )}
            </Dialog.Footer>
        </Dialog>
    );
}

/** A label, its field, and what is wrong with it or helps with it. */
export function Field({ label, help, error, children }: { label: string; help?: ReactNode; error?: string; children: (id: string) => ReactNode }) {
    const id = useId();
    return (
        <div className='botsx-field'>
            <label className='botsx-label' htmlFor={id}>
                {label}
            </label>
            {children(id)}
            {error ? <Wrong>{error}</Wrong> : help && <Quiet>{help}</Quiet>}
        </div>
    );
}

export function Tabs<T extends string>({ all, now, label, onChange }: { all: { id: T; name: string; count?: number }[]; now: T; label: string; onChange: (id: T) => void }) {
    const list = useRef<HTMLDivElement>(null);
    const keys = (event: KeyboardEvent, place: number) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        const forward = event.key === (getComputedStyle(event.currentTarget).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
        const next = (place + (forward ? 1 : -1) + all.length) % all.length;
        onChange(all[next]!.id);
        list.current?.querySelectorAll<HTMLElement>('[role=tab]')[next]?.focus();
    };
    return (
        <div ref={list} role='tablist' aria-label={label} className='botsx-tabs'>
            {all.map((tab, place) => (
                <button key={tab.id} type='button' role='tab' id={`botsx-tab-${tab.id}`} aria-controls='botsx-panel' aria-selected={tab.id === now} tabIndex={tab.id === now ? 0 : -1} className='botsx-tab' onClick={() => onChange(tab.id)} onKeyDown={(event) => keys(event, place)}>
                    {tab.name}
                    {!!tab.count && <span className='botsx-count'>{tab.count}</span>}
                </button>
            ))}
        </div>
    );
}

/** One of several: the chosen one has the border of the theme's colour. */
export function Choices<T extends string | number>({ label, all, now, onChange, columns }: { label: string; all: { id: T; name: ReactNode; text?: ReactNode }[]; now: T | null; onChange: (id: T) => void; columns?: boolean }) {
    const name = useId();
    return (
        <fieldset className='botsx-field'>
            <legend className='botsx-label'>{label}</legend>
            <div className='botsx-choices' data-columns={columns || undefined}>
                {all.map((one) => (
                    <label key={one.id} className='botsx-choice' data-on={one.id === now || undefined}>
                        <input type='radio' className='botsx-hidden' name={name} checked={one.id === now} onChange={() => onChange(one.id)} />
                        <span className='botsx-strong'>{one.name}</span>
                        {one.text && <span className='botsx-quiet'>{one.text}</span>}
                    </label>
                ))}
            </div>
        </fieldset>
    );
}

