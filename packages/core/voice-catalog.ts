import type { EngineId, Voice } from '../types';
import { localRequest, postLocal } from './local-api';

export const engineName: Record<EngineId, string> = {
  kokoro: 'Kokoro', browser: 'Web Speech', piper: 'Piper', 'api-local': 'API local', azure: 'Azure Speech',
  personal: 'Voice Lab',
};
export const canUseInChat = (voice: Voice) => voice.engine !== 'azure';
export const supportsObs = (voice: Voice) => voice.engine !== 'browser' && voice.engine !== 'azure';

export const voiceCatalog = {
  async list(): Promise<Voice[]> { return (await localRequest('/voice-catalog')).json(); },
  installPiper: (id: string) => postLocal('/voice-models/piper/' + encodeURIComponent(id)),
  async removePiper(id: string) {
    await localRequest('/voice-models/piper/' + encodeURIComponent(id), { method: 'DELETE' });
  },
  saveLocal: (voice: { endpoint: string; name: string; model: string; voice: string; locale: string }) =>
    postLocal<Voice>('/voice-apis/local', voice),
  async removeLocal(id: string) { await localRequest('/voice-apis/local/' + encodeURIComponent(id), { method: 'DELETE' }); },
  async removePersonal(id: string) { await localRequest('/voice-lab/profiles/' + encodeURIComponent(id), { method: 'DELETE' }); },
  azureCatalog: () => postLocal<Voice[]>('/voice-apis/azure/catalog'),
};
