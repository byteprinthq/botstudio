import './styles.css';
import { definePterodactylExtension, http, useCurrentUser } from '@pterodactyl/sdk';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useOpen, useSaid } from './plans';
import { named } from './named';

export default definePterodactylExtension({
    setup({ screens }) {
        // Only administrators get an answer from it, so nobody else is offered the page.
        screens.register('host', named(() => import('./Host')), { visible: () => useCurrentUser().rootAdmin });
        screens.register('main', named(() => import('./Page')), {
            // Only for servers whose egg runs a bot for Zrzur.
            visible: function useBotServer({ server }) {
                const open = useOpen('botstudio', server);
                const uuid = server?.attributes.uuid ?? '';
                const said = useSaid<{ show: boolean }>('botstudio', uuid);
                const asks = !!uuid && open && !said;
                // Mostly the panel has said it together with the server. If not it is asked, and until it has answered the panel waits.
                const { data } = useSuspenseQuery({
                    queryKey: ['ext', 'botstudio', 'here', uuid, asks],
                    queryFn: async (): Promise<{ show: boolean; unknown?: boolean }> => {
                        try {
                            return (await http.get<{ show: boolean }>(`/api/client/servers/${uuid}/extensions/botstudio/here`)).data;
                        } catch {
                            // Unknown is not "no": it is asked again soon.
                            return { show: false, unknown: true };
                        }
                    },
                    initialData: asks ? undefined : { show: false },
                    staleTime: ({ state }) => (!asks ? Infinity : state.data?.unknown ? 5000 : 60_000),
                    retry: false,
                });
                return open && (said ?? data).show;
            },
        });
    },
});
