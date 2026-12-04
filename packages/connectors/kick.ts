import type { ChatMessage } from '../types';
import { localRequest } from '../core/local-api';

export type KickConnection = {
  configured: boolean;
  state: 'idle' | 'connected' | 'reconnecting' | 'error';
  error: string | null;
  channel: string;
  epoch: string;
  cursor: number;
  events: ChatMessage[];
};

export const kick = {
  async status(cursor?: { after: number; epoch: string }): Promise<KickConnection> {
    const query = cursor ? '?' + new URLSearchParams({ after: String(cursor.after), epoch: cursor.epoch }) : '';
    return (await localRequest('/kick/status' + query, { signal: AbortSignal.timeout(5500) })).json();
  },
  async connect(language: string): Promise<KickConnection> {
    return (await localRequest('/kick/session', {
      method: 'POST', body: JSON.stringify({ language }), headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(16000),
    })).json();
  },
  async disconnect() {
    await localRequest('/kick/session', { method: 'DELETE', signal: AbortSignal.timeout(6000) });
  },
};
