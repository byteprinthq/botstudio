import { http, httpErrorToHuman, toast, useCurrentServerRequired } from '@pterodactyl/sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

export type Value = string | number | boolean | Value[] | { [key: string]: Value };
export type Options = { [key: string]: Value };

export interface FieldAbout {
    kind: 'switch' | 'number' | 'choice' | 'colour' | 'room' | 'role' | 'group' | 'rooms' | 'text' | 'long' | 'url' | 'words' | 'list' | 'slug' | 'pick';
    default: Value;
    min?: number;
    max?: number;
    /** kind pick: which list of the page "Bot" it is chosen from. */
    of?: 'messages' | 'forms';
    must?: boolean;
    /** Any role, not only one the bot can give. */
    any?: boolean;
    choices?: (string | number)[];
    /** What can be written in braces. */
    names?: string[];
    /** Shown only while another field is on, or has the value behind the colon. */
    when?: string;
    needs?: { intents?: string[]; rights?: string[] };
    /** kind list: every row has an id that stays with it. */
    id?: boolean;
    fields?: Record<string, FieldAbout>;
}
export interface ModuleAbout {
    /** Not among the modules: it has tabs of its own. */
    hidden?: boolean;
    intents?: string[];
    rights: string[];
    commands?: string[];
    fields: Record<string, FieldAbout>;
}
export interface Settings {
    language: string;
    status: { mode: string; text: string };
    modules: Record<string, Options>;
}
export interface BotServer {
    id: string;
    name: string;
    members: number;
    missing: string[];
    rooms: { id: string; name: string }[];
    groups: { id: string; name: string }[];
    roles: { id: string; name: string; can: boolean }[];
}
export interface Live {
    at: number;
    began: number;
    stopped: boolean;
    ping: number;
    modules: string[];
    asleep: { id: string; intents: string[] }[];
    numbers: { answers?: number; requests?: number; limits?: number; reconnects?: number; average?: number; slowest?: number };
    minutes: number[];
    count: number;
    errors: { kind: string; text: string; detail: string; file: string; line: number; at: number; times: number }[];
    servers: BotServer[];
}
export interface BotIs {
    id: string;
    name: string;
    avatar: string | null;
}
export type State = 'offline' | 'starting' | 'running' | 'stopping' | null;
export interface Studio {
    can: Record<'view' | 'setup' | 'modules' | 'start' | 'restart' | 'stop' | 'console' | 'files', boolean>;
    state: State;
    health: { why: string; line: string } | null;
    live: Live | null;
    base: { kind: 'ours' | 'python' | 'empty' | 'own'; runs: boolean; old: boolean } | null;
    settings: Settings | null;
    mark: string | null;
    broken: boolean;
    token: boolean;
    bot: BotIs | null;
    twice: boolean;
    portal: string;
    app: string;
    most: number;
    modules: Record<string, ModuleAbout>;
    needs: { intents: string[]; rights: string[]; number: string } | null;
}

export function useApi() {
    const { uuid } = useCurrentServerRequired().attributes;
    const client = useQueryClient();
    const key = ['ext', 'botstudio', uuid];
    return {
        uuid,
        key,
        base: `/api/client/servers/${uuid}/extensions/botstudio`,
        power: (signal: 'start' | 'stop' | 'restart') => http.post(`/api/client/servers/${uuid}/power`, { signal }),
        refresh: () => client.invalidateQueries({ queryKey: key }),
    };
}

/** What the page shows, and every few seconds what changes by itself. */
export function useStudio() {
    const { base, key } = useApi();
    const client = useQueryClient();
    const all = useQuery({ queryKey: key, queryFn: async () => (await http.get<Studio>(base)).data });
    useQuery({
        queryKey: [...key, 'live'],
        queryFn: async () => {
            const { data } = await http.get<Pick<Studio, 'state' | 'live' | 'health'>>(`${base}/live`);
            client.setQueryData<Studio>(key, (before) => before && { ...before, ...data });
            return data;
        },
        enabled: !!all.data,
        // Hidden tabs do not ask: that is how the panel's queries are.
        refetchInterval: all.data?.state === 'starting' || all.data?.state === 'stopping' ? 2500 : 10_000,
    });
    return all;
}

/** One request that changes something: its failure is said, and the page reads anew afterwards. */
export function useSend<T = unknown, V = void>(send: (value: V, base: string) => Promise<{ data: T }>, done?: (data: T, value: V) => void) {
    const { base, refresh } = useApi();
    return useMutation({
        mutationFn: async (value: V) => (await send(value, base)).data,
        onSuccess: (data, value) => done?.(data, value),
        onError: (error) => toast.error(httpErrorToHuman(error)),
        onSettled: () => void refresh(),
    });
}

export const inviteOf = (app: string, id: string, number: string) => `${app}/bot/${id}?permissions=${number}`;
