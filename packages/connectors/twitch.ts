import type { ChatMessage, Language } from '../types';
import { localRequest, postLocal } from '../core/local-api';

export type TwitchConnection = {
  state: 'idle' | 'authorizing' | 'connecting' | 'connected' | 'reconnecting' | 'error';
  error: string | null; authorizationUrl: string | null; account: string; channel: string; epoch: string; cursor: number; events: ChatMessage[];
};

export const twitch = {
  async status(cursor?: { after: number; epoch: string }): Promise<TwitchConnection> {
    const query = cursor ? '?' + new URLSearchParams({ after: String(cursor.after), epoch: cursor.epoch }) : '';
    return (await localRequest('/twitch/status' + query)).json();
  },
  authorize: (payload: { clientId: string; channel: string; language: Language }) =>
    postLocal<{ url: string }>('/twitch/authorize', payload),
  async disconnect() { await localRequest('/twitch/session', { method: 'DELETE' }); },
};
