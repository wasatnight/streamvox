import { useEffect, useState } from 'react';
import { localRequest } from '../../../packages/core/local-api';
import type { Language } from '../../../packages/types';

export type VoiceDevice = 'cpu' | 'cuda' | 'cuda-graphs';
export type LabStatus = {
  installed: boolean; stage: 'idle' | 'dependencies' | 'model' | 'warming'; error: string | null;
  phrases: Record<Language, string[]>; device: VoiceDevice; cudaRuntime: boolean; cudaGraphsRuntime?: boolean; warm: boolean;
  gpu?: { name?: string; freeMiB?: number }; deviceError?: string;
  cudaPackage?: { available: boolean; stage: 'idle' | 'downloading' | 'verifying'; error: string | null };
  preparedVoices?: string[];
};

export function useVoiceLabStatus() {
  const [status, setStatus] = useState<LabStatus | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let timer = 0;
    const poll = async () => {
      try {
        const next: LabStatus = await (await localRequest('/voice-lab/status', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(2500)]),
        })).json();
        if (!controller.signal.aborted) setStatus(next);
      } catch {
        if (!controller.signal.aborted) setStatus(null);
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(poll, 1800);
      }
    };
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, []);
  return [status, setStatus] as const;
}
