import type { ChatMessage } from '../types';
import { localRequest, postLocal } from '../core/local-api';

export type TikTokConnection = {
  state: 'idle' | 'connecting' | 'connected' | 'reconnecting';
  error: string | null;
  cursor: number;
  epoch: string;
  events: ChatMessage[];
};

export const tiktok = {
  async status(cursor?: { after: number; epoch: string }): Promise<TikTokConnection> {
    const query = cursor ? '?' + new URLSearchParams({ after: String(cursor.after), epoch: cursor.epoch }) : '';
    return (await localRequest('/tiktok/status' + query)).json();
  },
  connect: (language: string) => postLocal<TikTokConnection>('/tiktok/session', { experimental: true, language }),
  async disconnect() { await localRequest('/tiktok/session', { method: 'DELETE' }); },
};
