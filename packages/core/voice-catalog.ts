import type { EngineId, Voice } from '../types';
import { localRequest, postLocal } from './local-api';

export const engineName: Record<EngineId, string> = {
  browser: 'Web Speech', piper: 'Piper', 'api-local': 'API local', azure: 'Azure Speech',
  elevenlabs: 'ElevenLabs', personal: 'Voice Lab', character: 'Personajes',
};
export const canUseInChat = (voice: Voice) => voice.engine !== 'azure' && voice.engine !== 'elevenlabs' && !voice.previewOnly;
export const supportsObs = (voice: Voice) => voice.engine !== 'browser' && voice.engine !== 'azure';

export type LocalVoiceConfig = {
  endpoint: string; name: string; model: string; voice: string; locale: string;
  provider: 'compatible' | 'qwen' | 'chatterbox' | 'voxcpm';
  style: 'goblin' | 'cartoon' | 'horror';
  chat: boolean;
};

export const voiceCatalog = {
  async list(): Promise<Voice[]> { return (await localRequest('/voice-catalog')).json(); },
  installPiper: (id: string) => postLocal('/voice-models/piper/' + encodeURIComponent(id)),
  async removePiper(id: string) {
    await localRequest('/voice-models/piper/' + encodeURIComponent(id), { method: 'DELETE' });
  },
  saveLocal: (voice: LocalVoiceConfig) =>
    postLocal<Voice & { probeMs?: number }>('/voice-apis/local', voice, AbortSignal.timeout(40_000)),
  async removeLocal(id: string) { await localRequest('/voice-apis/local/' + encodeURIComponent(id), { method: 'DELETE' }); },
  async removePersonal(id: string) { await localRequest('/voice-lab/profiles/' + encodeURIComponent(id), { method: 'DELETE' }); },
  azureCatalog: () => postLocal<Voice[]>('/voice-apis/azure/catalog'),
};
