import { useState } from 'react';
import { voiceCatalog } from '../../../packages/core/voice-catalog';
import type { LocalVoiceConfig } from '../../../packages/core/voice-catalog';
import { errorText, useCopy } from './i18n';
import { refreshVoiceCatalog, useStudio } from './store';

const defaults = {
  compatible: { endpoint: 'http://127.0.0.1:8880/v1', model: '', voice: '' },
  qwen: { endpoint: 'http://127.0.0.1:8091/v1', model: 'Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign', voice: 'default' },
  chatterbox: { endpoint: 'http://127.0.0.1:8092/v1', model: 'chatterbox', voice: 'default' },
  voxcpm: { endpoint: 'http://127.0.0.1:8093/v1', model: 'openbmb/VoxCPM2', voice: 'default' },
};
const providerLabels = { compatible: 'OpenAI API', qwen: 'Qwen3-TTS VoiceDesign', chatterbox: 'Chatterbox', voxcpm: 'VoxCPM2' };

export function VoiceApisPanel({ showAzure, showCharacters }: { showAzure: () => void; showCharacters: () => void }) {
  const t = useCopy();
  const status = useStudio(state => state.modelStatus);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState<LocalVoiceConfig>({ ...defaults.compatible, name: '', locale: 'es-MX', provider: 'compatible', style: 'goblin', chat: true });
  const character = form.provider !== 'compatible';
  const styles = { goblin: t('Duende bromista', 'Mischievous goblin'), cartoon: t('Presentadora animada', 'Cartoon host'), horror: t('Narrador de terror', 'Horror narrator') };
  const names = { endpoint: t('Dirección local', 'Local URL'), name: t('Nombre visible', 'Display name'),
    model: t('ID de modelo', 'Model ID'), voice: t('ID de voz', 'Voice ID'), locale: t('Variante de idioma', 'Locale') };
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setResult('');
    try { await action(); }
    catch (reason) {
      setError(errorText(reason instanceof DOMException && reason.name === 'TimeoutError' ? 'voice_api_offline' :
        reason instanceof Error ? reason.message : 'request_failed', t));
    }
    finally { setBusy(false); }
  }
  return <details className="panel voice-api-panel">
    <summary>{t('APIs de voz', 'Voice APIs')}</summary>
    <div className="voice-api-columns">
      <form onSubmit={event => {
        event.preventDefault();
        void run(async () => {
          const voice = await voiceCatalog.saveLocal(form);
          await refreshVoiceCatalog();
          if (voice.probeMs !== undefined) {
            showCharacters();
            const time = (voice.probeMs / 1000).toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' s';
            setResult(t('Voz verificada y agregada. Prueba de síntesis ', 'Voice verified and added. Synthesis test ') + time);
          } else setResult(t('Voz de API local agregada.', 'Local API voice added.'));
        });
      }}>
        <h3>{t('API local compatible', 'Compatible local API')}</h3>
        <p className="hint">{t('Agrega una voz de un servidor que implemente /v1/audio/speech y devuelva WAV.', 'Add a voice from a server that implements /v1/audio/speech and returns WAV.')}</p>
        <div className="voice-api-fields">
          <label>{t('Motor de API local', 'Local API engine')}
            <select value={form.provider} disabled={busy} onChange={event => {
              const provider = event.target.value as LocalVoiceConfig['provider'];
              setForm({ ...form, ...defaults[provider], provider, chat: provider === 'compatible',
                name: provider === 'compatible' ? '' : styles[form.style] });
            }}>
              {Object.entries(providerLabels).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
            </select>
          </label>
          {character && <label>{t('Estilo del personaje', 'Character style')}
            <select value={form.style} disabled={busy} onChange={event => {
              const style = event.target.value as LocalVoiceConfig['style'];
              setForm({ ...form, style, name: form.name === styles[form.style] ? styles[style] : form.name });
            }}>
              {Object.entries(styles).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
            </select>
          </label>}
          {(['endpoint', 'name', 'model', 'voice', 'locale'] as const).map(key =>
            <label key={key}>{names[key]}<input required value={form[key]} disabled={busy} maxLength={{ endpoint: 100, name: 70, model: 80, voice: 100, locale: 20 }[key]}
              onChange={event => setForm({ ...form, [key]: event.target.value })} /></label>)}
        </div>
        {character && <p className="hint">{t('Inicia el servidor local antes de verificar. Usa es-MX o en-US. En VoxCPM2, el ID default aplica el estilo; un ID de voz guardado usa ese personaje.',
          'Start the local server before verifying. Use es-MX or en-US. VoxCPM2 uses the style with the default ID, or the character matching a saved voice ID.')}</p>}
        {character && <label className="checkbox">
          <input type="checkbox" checked={form.chat} disabled={busy} onChange={event => setForm({ ...form, chat: event.target.checked })} />
          {t('Usar también en la cola del chat', 'Also use in the chat queue')}
        </label>}
        <button className="button secondary" disabled={busy || !status}>{busy ? t('Probando…', 'Testing…') :
          character ? t('Verificar y agregar', 'Verify and add') : t('Agregar voz local', 'Add local voice')}</button>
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
