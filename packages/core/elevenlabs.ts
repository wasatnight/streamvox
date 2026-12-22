import { localRequest, postLocal } from './local-api';
import type { Voice } from '../types';

export type ElevenVoice = Voice & {
  access: 'free'; liveEligible?: boolean; sampleText: string; estimatedCredits: number; style?: string;
};
export type ElevenLiveStatus = {
  active: boolean; reason: string | null; voice: string; creditLimit: number; maxLength: number;
  reservedCredits: number; estimatedUsed: number; remaining: number; estimatedRate: number;
};
export type ElevenAuthorization = ElevenLiveStatus & { authorization: string };

export const elevenEndpoint = '/voice-apis/elevenlabs';

export const elevenLive = {
  enable: (voice: string, creditLimit: number, maxLength: number) => postLocal<ElevenAuthorization>(
    elevenEndpoint + '/live', { voice, creditLimit, maxLength, confirmed: true }, AbortSignal.timeout(35_000)),
  async status(signal?: AbortSignal): Promise<ElevenLiveStatus | { active: false; reason: null }> {
    return (await localRequest(elevenEndpoint + '/live', { signal })).json();
  },
  stop: (authorization: string) => postLocal(elevenEndpoint + '/live/stop', { authorization }),
};
