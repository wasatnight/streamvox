import { useEffect } from 'react';
import { twitch } from '../../../packages/connectors/twitch';
import { kick } from '../../../packages/connectors/kick';
import { isTikTokActivity, tiktok } from '../../../packages/connectors/tiktok';
import type { TikTokFeedEvent } from '../../../packages/connectors/tiktok';
import { obs } from '../../../packages/core/obs';
import { useStudio } from './store';

export function useLiveServices(enabled: boolean) {
  const tiktokExperimental = useStudio(state => state.tiktokExperimental);
  useTwitchAndObs(enabled);
  useChatFeed(enabled, 'kick', kick.status);
  useChatFeed(enabled && tiktokExperimental, 'tiktok', tiktok.status);
}

type Cursor = { after: number; epoch: string };
function useTwitchAndObs(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    let cursor: Cursor | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const [twitchResult, obsResult] = await Promise.allSettled([twitch.status(cursor), obs.status()]);
      if (!mounted) return;
      const current = useStudio.getState();
      const connection = twitchResult.status === 'fulfilled' ? twitchResult.value : null;
      const next = connection && { state: connection.state, account: connection.account, channel: connection.channel, error: connection.error, authorizationUrl: connection.authorizationUrl };
      const currentObs = obsResult.status === 'fulfilled' ? { enabled: obsResult.value.enabled, attached: obsResult.value.attached } : null;
      if (JSON.stringify(current.twitch) !== JSON.stringify(next) || JSON.stringify(current.obs) !== JSON.stringify(currentObs)) {
        useStudio.setState({ twitch: next, obs: currentObs });
      }
      if (connection) {
        cursor = { after: connection.cursor, epoch: connection.epoch };
        for (const message of connection.events) current.receive(message);
      }
      timer = setTimeout(poll, connection?.state === 'connected' ? 480 : 1250);
    };
    void poll();
    return () => { mounted = false; clearTimeout(timer); };
  }, [enabled]);
}

function useChatFeed<T extends { epoch: string; cursor: number; events: TikTokFeedEvent[]; state: string }>(
  enabled: boolean, platform: 'kick' | 'tiktok', status: (cursor?: Cursor) => Promise<T>,
) {
  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    let cursor: Cursor | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const result = await status(cursor).catch(() => null);
      if (!mounted) return;
      const current = useStudio.getState();
      if (result) {
        const { epoch, cursor: after, events, ...connection } = result;
        cursor = { after, epoch };
        if (JSON.stringify(current[platform]) !== JSON.stringify(connection)) useStudio.setState({ [platform]: connection });
        for (const event of events) {
          if (isTikTokActivity(event)) current.receiveTikTokActivity(event);
          else current.receive(event);
        }
      } else if (current[platform]) useStudio.setState({ [platform]: null });
      timer = setTimeout(poll, result?.state === 'connected' ? 480 : 1600);
    };
    void poll();
    return () => { mounted = false; clearTimeout(timer); };
  }, [enabled, platform, status]);
}
