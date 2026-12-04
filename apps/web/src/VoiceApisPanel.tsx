import { useState } from 'react';
import { voiceCatalog } from '../../../packages/core/voice-catalog';
import { errorText, useCopy } from './i18n';
import { refreshVoiceCatalog, useStudio } from './store';

export function VoiceApisPanel({ showAzure }: { showAzure: () => void }) {
  const t = useCopy();
  const status = useStudio(state => state.modelStatus);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState({ endpoint: 'http://127.0.0.1:8880/v1', name: '', model: '', voice: '', locale: 'es-MX' });
  const names = { endpoint: t('Dirección local', 'Local URL'), name: t('Nombre visible', 'Display name'),
    model: t('ID de modelo', 'Model ID'), voice: t('ID de voz', 'Voice ID'), locale: t('Variante de idioma', 'Locale') };
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setResult('');
    try { await action(); }
    catch (reason) { setError(errorText(reason instanceof Error ? reason.message : 'request_failed', t)); }
    finally { setBusy(false); }
  }
  return <details className="panel voice-api-panel">
    <summary>{t('APIs de voz', 'Voice APIs')}</summary>
    <div className="voice-api-columns">
      <form onSubmit={event => {
        event.preventDefault();
        void run(async () => {
          await voiceCatalog.saveLocal(form);
          await refreshVoiceCatalog();
          setResult(t('Voz de API local agregada.', 'Local API voice added.'));
        });
      }}>
        <h3>{t('API local compatible', 'Compatible local API')}</h3>
        <p className="hint">{t('Agrega una voz de un servidor que implemente /v1/audio/speech y devuelva WAV.', 'Add a voice from a server that implements /v1/audio/speech and returns WAV.')}</p>
        <div className="voice-api-fields">{(Object.keys(form) as (keyof typeof form)[]).map(key =>
          <label key={key}>{names[key]}<input required value={form[key]} maxLength={100} onChange={event => setForm({ ...form, [key]: event.target.value })} /></label>)}</div>
        <button className="button secondary" disabled={busy || !status}>{t('Agregar voz local', 'Add local voice')}</button>
      </form>
      <section>
        <h3>Azure Speech</h3>
        <p className="hint">{t('Solo muestras manuales. El botón de cada voz envía una frase de ejemplo a Microsoft.', 'Manual previews only. Each voice button sends an example phrase to Microsoft.')}</p>
        {!status?.azureConfigured && <p className="hint">{t('Configura el recurso y la clave en el servicio local para cargar el catálogo de tu región.', 'Configure the resource and key in the local service to load your regional catalog.')}</p>}
        <button type="button" className="button secondary" disabled={busy || !status?.azureConfigured} onClick={() => void run(async () => {
          await voiceCatalog.azureCatalog();
          await refreshVoiceCatalog();
          showAzure();
        })}>{t('Cargar voces de Azure', 'Load Azure voices')}</button>
      </section>
    </div>
    {(error || result) && <p className="library-notice" role="status">{error || result}</p>}
  </details>;
}
