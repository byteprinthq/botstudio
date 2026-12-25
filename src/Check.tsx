import type { Studio } from './api';
import { needsOf } from './needs';
import { Dot, Quiet } from './parts';
import { useWords } from './words';

/** Which intents and rights the bot needs, for what, and whether it has them. */
export function Check({ data }: { data: Studio }) {
    const { t, locale } = useWords();
    const on = Object.entries(data.settings?.modules ?? {}).filter(([, one]) => one.on === true);
    const live = data.state === 'running' && data.live && !data.live.stopped ? data.live : null;
    const lines = new Map<string, { name: string; for: string[]; bad: string }>();
    for (const [id, options] of on) {
        const { intents, rights } = needsOf(data.modules, { [id]: options });
        for (const intent of intents) {
            const line = lines.get(intent) ?? { name: t('check.intent', { name: t(`intent.${intent}`) }), for: [], bad: live?.asleep.some((one) => one.intents.includes(intent)) ? t('check.intent_off') : '' };
            line.for.push(t(`module.${id}`));
            lines.set(intent, line);
        }
        for (const right of rights) {
            const without = live?.servers.filter((one) => one.missing.includes(right)).map((one) => one.name) ?? [];
            const line = lines.get(right) ?? { name: t(`right.${right}`), for: [], bad: without.length ? t('check.missing', { servers: without.slice(0, 5).join(t('comma')) }) : '' };
            line.for.push(t(`module.${id}`));
            lines.set(right, line);
        }
    }
    if (!lines.size) return null;
    const list = new Intl.ListFormat(locale, { type: 'unit', style: 'short' });
    const known = !!live?.servers.length;
    return (
        <section className='botsx-box'>
            <h2>{t('check.title')}</h2>
            <Quiet>{t(known ? 'check.text' : 'check.later')}</Quiet>
            <ul className='botsx-lines'>
                {[...lines].map(([id, one]) => (
                    <li key={id}>
                        <div className='botsx-grow'>
                            <p>{one.name}</p>
                            <p className='botsx-quiet'>{list.format(one.for)}</p>
                        </div>
                        {known && (
                            <span className='botsx-state botsx-small'>
                                <Dot tone={one.bad ? 'bad' : 'good'} />
                                {one.bad || t('check.there')}
                            </span>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
}
