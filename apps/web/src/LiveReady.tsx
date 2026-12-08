import { useState } from 'react';
import { AudioLines, Bell, ClipboardCheck, Radio, Settings2 } from 'lucide-react';
import { localRequest, postLocal } from '../../../packages/core/local-api';
import { canUseInChat, supportsObs } from '../../../packages/core/voice-catalog';
import { findVoice } from '../../../packages/core/voice-routing';
import { errorText, platformName, useCopy } from './i18n';
import { PageTitle } from './Shared';
import { PlatformMark } from './PlatformMark';
import { currentVoices, useStudio } from './store';
import { useVoiceLabStatus } from './voice-lab-status';
import type { LabStatus } from './voice-lab-status';

function testVoice(state: ReturnType<typeof useStudio.getState>) {
  const choices = currentVoices(state).filter(voice => voice.installed && canUseInChat(voice) &&
    (state.output === 'desktop' || supportsObs(voice)));
  return findVoice(choices, state.voiceIds[state.language]) ?? choices.find(voice => voice.language === state.language);
}

export function LiveReady() {
  const t = useCopy();
  const s = useStudio();
  const [lab, setLab] = useVoiceLabStatus();
  const [profile, setProfile] = useState('');
  const [busy, setBusy] = useState(false);
  const [notices, setNotices] = useState<{ text: string; error: boolean }>({ text: '', error: false });
  const voice = testVoice(s);
  const personal = voice?.engine === 'personal';
  const voiceReady = personal && lab?.warm && lab.preparedVoices?.includes(voice.id);
  const hasObsVoice = currentVoices(s).some(item => item.installed && supportsObs(item));
  const connected = s.obs?.attached === true;
  const channelMuted = s.output === 'obs' ? s.obsMuted || !s.obsVolume : s.desktopMuted || !s.volume;
  const preparing = busy || lab?.stage === 'warming';
  const processor = lab?.device === 'cuda-graphs' ? t('NVIDIA CUDA rápido', 'NVIDIA CUDA fast')
    : lab?.device === 'cuda' ? 'NVIDIA CUDA FP32' : 'CPU';

  async function action(run: () => Promise<void>) {
    setBusy(true);
    setNotices({ text: '', error: false });
    try { await run(); }
    catch (error) {
      setNotices({ text: errorText(error instanceof Error ? error.message : 'request_failed', t), error: true });
    } finally { setBusy(false); }
  }

  async function prepare() {
    if (profile) s.loadProfile(profile);
    const next = testVoice(useStudio.getState());
    if (!next) throw Error('no_voice');
    if (next.engine === 'personal' && (!lab?.warm || !lab.preparedVoices?.includes(next.id))) {
      const status = await postLocal<LabStatus>('/voice-lab/warm', { voice: next.id });
      setLab(status);
      if (status.stage !== 'warming' && !status.preparedVoices?.includes(next.id)) throw Error('busy');
      return;
    }
    setNotices({ text: profile ? t('Perfil aplicado. Voz lista para probar.', 'Profile applied. Voice ready to test.')
      : t('Voz lista para probar.', 'Voice ready to test.'), error: false });
  }

  function checkVoice() {
    if (!voice) return;
    s.preview({ voice, language: voice.language, title: t('Prueba de directo', 'Stream test'),
      text: t('Esto es una prueba de audio de StreamVox. El chat está listo para salir al aire.',
        'This is a StreamVox audio check. The chat is ready to go live.') });
  }

  async function checkAlert(kind: 'follow' | 'gift') {
    await localRequest('/obs/alert-test/' + kind + '?language=' + s.language, { method: 'POST' });
    setNotices({ text: kind === 'follow' ? t('Prueba de seguidor enviada a OBS.', 'Follower test sent to OBS.')
      : t('Prueba de regalo enviada a OBS.', 'Gift test sent to OBS.'), error: false });
  }

  return <>
    <PageTitle title={t('Modo Directo', 'Live mode')} description={t('Recupera tu perfil y comprueba lo que se verá y escuchará en el directo.',
      'Restore your profile and check what viewers will see and hear.')} />
    <div className="ready-layout">
      <section className="panel editor-panel ready-setup" aria-labelledby="ready-setup-title">
        <h2 id="ready-setup-title"><ClipboardCheck size={21} />{t('Preparación del estudio', 'Studio setup')}</h2>
        <label>{t('Perfil del directo', 'Stream profile')}
          <select value={profile} disabled={preparing || s.state !== 'idle'} onChange={event => setProfile(event.target.value)}>
            <option value="">{t('Ajustes actuales', 'Current settings')}</option>
            {s.profiles.map(item => <option key={item.name}>{item.name}</option>)}
          </select>
        </label>
        {!s.profiles.length && <a className="text-link" href="#studio/settings"><Settings2 size={16} />{t('Guardar un perfil en Ajustes', 'Save a profile in Settings')}</a>}
        <div className="ready-voice">
          <AudioLines size={23} aria-hidden="true" />
          <div><strong>{voice?.name ?? t('Elige una voz', 'Choose a voice')}</strong>
            {personal && lab && <p className="hint" role="status">{processor} · {lab.stage === 'warming' ? t('Preparando voz…', 'Preparing voice…')
              : voiceReady ? t('Voz preparada', 'Voice prepared') : t('Pendiente de precarga', 'Preload pending')}</p>}
          </div>
          <a className="text-link" href={personal ? '#studio/voice-lab' : '#studio/voices'}>{personal ? 'Voice Lab' : t('Biblioteca de voces', 'Voice library')}</a>
        </div>
        {personal && (lab?.deviceError || lab?.error) && <p className="form-error" role="status">{errorText(lab.deviceError || lab.error || '', t)}</p>}
        <button className="button primary" type="button" disabled={preparing || s.state !== 'idle' || (!voice && !profile)}
          onClick={() => void action(prepare)}><Radio size={17} />{preparing ? t('Preparando…', 'Preparing…') : t('Preparar directo', 'Prepare stream')}</button>
      </section>
      <section className="panel editor-panel ready-connections" aria-labelledby="ready-connections-title">
        <h2 id="ready-connections-title">{t('Conexiones', 'Connections')}</h2>
        <ul>
          {(['twitch', 'kick', 'tiktok'] as const).map(platform => {
            const state = s[platform]?.state;
            const on = state === 'connected';
            const pending = state === 'connecting' || state === 'reconnecting' || state === 'authorizing';
            return <li key={platform}><span><PlatformMark platform={platform} />{platformName[platform]}</span>
              <span className={'status-badge ' + (on ? 'on' : '')}><span className="status-dot" />
                {on ? t('Conectado', 'Connected') : pending ? t('Conectando', 'Connecting') : t('Sin conectar', 'Disconnected')}</span></li>;
          })}
          <li><span><Radio size={16} />OBS</span><span className={'status-badge ' + (connected ? 'on' : '')}><span className="status-dot" />
            {connected ? t('Fuente conectada', 'Source connected') : t('Esperando fuente', 'Waiting for source')}</span></li>
        </ul>
        <a className="text-link" href="#studio/integrations">{t('Abrir Integraciones', 'Open Integrations')}</a>
      </section>
      <section className="panel editor-panel ready-checks" aria-labelledby="ready-checks-title">
        <h2 id="ready-checks-title">{t('Pruebas de salida', 'Output checks')}</h2>
        <div className="ready-check-grid">
          <div>
            <label>{t('Salida de la voz', 'Voice output')}
              <select value={s.output} disabled={s.state !== 'idle' || preparing} onChange={event => s.prefs({ output: event.target.value === 'obs' ? 'obs' : 'desktop' })}>
                <option value="desktop">{t('Escritorio', 'Desktop')}</option>
                <option value="obs" disabled={!connected || !hasObsVoice}>OBS</option>
              </select>
            </label>
            {channelMuted && <p className="hint">{t('La salida seleccionada está silenciada. Ajusta el nivel en el mezclador.',
              'The selected output is muted. Adjust the level in the mixer.')}</p>}
            <button type="button" className="button secondary" disabled={!voice || s.state !== 'idle' || s.muted || channelMuted || preparing || (s.output === 'obs' && !connected)}
              onClick={checkVoice}><AudioLines size={17} />{t('Probar voz', 'Test voice')}</button>
          </div>
          <div>
            <h3>{t('Alertas de TikTok en OBS', 'TikTok alerts in OBS')}</h3>
            {!connected && <p className="hint">{t('Abre la fuente de navegador de StreamVox en OBS para probar las alertas.', 'Open the StreamVox Browser Source in OBS to test alerts.')}</p>}
            <div className="ready-actions">
              <button type="button" className="button secondary" disabled={busy || !connected} onClick={() => void action(() => checkAlert('follow'))}><Bell size={17} />
                {t('Probar seguidor', 'Test follower')}</button>
              <button type="button" className="button secondary" disabled={busy || !connected} onClick={() => void action(() => checkAlert('gift'))}><Bell size={17} />
                {t('Probar regalo', 'Test gift')}</button>
            </div>
          </div>
        </div>
        {notices.text && <p role={notices.error ? 'alert' : 'status'} className={notices.error ? 'form-error' : 'hint'}>{notices.text}</p>}
      </section>
    </div>
  </>;
}
