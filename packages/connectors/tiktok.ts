import type { ChatMessage } from '../types';
import { localRequest, postLocal } from '../core/local-api';

export type TikTokActivity = Omit<ChatMessage, 'metadata'> & {
  metadata: { event: 'follow' | 'gift'; gift?: string; count?: number };
};
export type TikTokFeedEvent = ChatMessage | TikTokActivity;

export function isTikTokActivity(event: TikTokFeedEvent): event is TikTokActivity {
  return event.source === 'tiktok' && (['follow', 'gift'] as readonly string[]).includes(event.metadata.event ?? '');
}

export type TikTokConnection = {
  state: 'idle' | 'connecting' | 'connected' | 'reconnecting';
  error: string | null;
  cursor: number;
  epoch: string;
  events: TikTokFeedEvent[];
};

export const tiktok = {
  async status(cursor?: { after: number; epoch: string }): Promise<TikTokConnection> {
    const query = cursor ? '?' + new URLSearchParams({ after: String(cursor.after), epoch: cursor.epoch }) : '';
    return (await localRequest('/tiktok/status' + query)).json();
  },
  connect: (language: string) => postLocal<TikTokConnection>('/tiktok/session', { experimental: true, language }),
  async disconnect() { await localRequest('/tiktok/session', { method: 'DELETE' }); },
};
