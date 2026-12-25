import { http, httpErrorToHuman, toast } from '@pterodactyl/sdk';
import { useRef, useState } from 'react';
import { useApi } from './api';
import { useWords } from './words';

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Asks the running bot, and looks for its answer. null: there was none, and that has been said. */
export function useBot<T = Record<string, unknown>>() {
    const { base, power } = useApi();
    const { t } = useWords();
    const [busy, setBusy] = useState(false);
    const now = useRef(false);
    const ask = async (body: Record<string, unknown>): Promise<T | null> => {
        if (now.current) return null;
        now.current = true;
        setBusy(true);
        try {
            const { data } = await http.post<{ id: string; start: boolean }>(`${base}/ask`, body);
            // The play area starts the bot when it is off; the first start may have to bring packages.
            if (data.start) await power('start');
            for (const end = Date.now() + (data.start ? 90_000 : 15_000); Date.now() < end; ) {
                await wait(700);
                const { answer } = (await http.get<{ answer: (T & { wrong?: { kind: string; text: string } }) | null }>(`${base}/ask/${data.id}`)).data;
                if (!answer) continue;
                if (answer.wrong) {
                    toast.error([t(answer.wrong.kind === 'off' ? 'no_answer' : `error.${answer.wrong.kind}`), answer.wrong.text].filter(Boolean).join(': '));
                    return null;
                }
                return answer;
            }
            toast.error(t('no_answer'));
        } catch (error) {
            toast.error(httpErrorToHuman(error));
        } finally {
            now.current = false;
            setBusy(false);
        }
        return null;
    };
    return { ask, busy };
}
