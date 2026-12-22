import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import {
  Activity, ArrowDownLeft, ArrowLeft, AudioLines, ChevronRight, Gift, Headphones, LayoutDashboard, ListMusic, Maximize2,
  MessageSquare, Mic, Minimize2, Radio, Send, Settings2, ShieldCheck, Square, Trash2, UserPlus, X,
} from 'lucide-react';
import { Brand, LiquidArt } from '../../../packages/ui/Brand';
import { announceAuthor, platforms, roles } from '../../../packages/core/moderation';
import { chatAuthorColor } from '../../../packages/core/chat-author';
import { simulate } from '../../../packages/connectors';
import { isTikTokActivity } from '../../../packages/connectors/tiktok';
import type { TikTokActivity } from '../../../packages/connectors/tiktok';
import type { Platform, Role } from '../../../packages/types';
import { canUseInChat } from '../../../packages/core/voice-catalog';
import { displayLanguage, errorText, platformName, reasonText, useCopy } from './i18n';
import { chatLanguages, currentVoices, useStudio } from './store';
import { Locale, PageTitle, Player } from './Shared';
import { PlatformMark } from './PlatformMark';
import { Library, VoiceStudio } from './Voices';
import { VoiceLab } from './VoiceLab';
import { Moderation, Settings } from './Preferences';
import { KickPanel, ObsPanel, TikTokPanel, TwitchPanel } from './LiveIntegrations';
import { AudioMixer } from './OutputLevel';
import { LiveReady } from './LiveReady';

export const sections = ['dashboard', 'live', 'voices', 'voice-studio', 'voice-lab', 'moderation', 'settings', 'integrations'] as const;
export type Section = typeof sections[number];
const route = (section: Section) => section === 'dashboard' ? '#studio' : '#studio/' + section;

export function Studio({ section }: { section: Section }) {
  const t = useCopy();
  const authorization = useStudio(state => state.elevenAuthorization?.authorization);
  useEffect(() => {
    if (!authorization) return;
    const abort = new AbortController();
    const update = () => void useStudio.getState().refreshEleven(
      AbortSignal.any([abort.signal, AbortSignal.timeout(2500)]),
    ).catch(() => undefined);
    update();
    const timer = setInterval(update, 2500);
    return () => { clearInterval(timer); abort.abort(); };
  }, [authorization]);
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const list = navRef.current;
    const current = list?.querySelector('[aria-current="page"]');
    if (!list || !current || list.scrollWidth <= list.clientWidth) return;
    const panel = list.getBoundingClientRect();
    const link = current.getBoundingClientRect();
    if (link.right > panel.right) list.scrollLeft += link.right - panel.right + 5;
    if (link.left < panel.left) list.scrollLeft -= panel.left - link.left + 5;
  }, [section]);
  const s = useStudio();
  const { compact, prefs } = s;
  const hasVoice = s.elevenAuthorization?.active || currentVoices(s).some(voice => voice.installed && canUseInChat(voice));
  const nav = [
    { id: 'dashboard', name: t('Panel de control', 'Dashboard'), icon: LayoutDashboard },
    { id: 'live', name: t('Modo Directo', 'Live mode'), icon: Radio },
    { id: 'voices', name: t('Biblioteca de voces', 'Voice library'), icon: Headphones },
    { id: 'voice-studio', name: 'Voice Studio', icon: AudioLines },
    { id: 'voice-lab', name: 'Voice Lab', icon: Mic },
    { id: 'moderation', name: t('Moderación', 'Moderation'), icon: ShieldCheck },
    { id: 'settings', name: t('Ajustes y perfiles', 'Settings & profiles'), icon: Settings2 },
    { id: 'integrations', name: t('Integraciones', 'Integrations'), icon: Radio },
  ] as const;
  const pane = {
    dashboard: <Dashboard />, live: <LiveReady />, voices: <Library />, 'voice-studio': <VoiceStudio />, 'voice-lab': <VoiceLab />,
    moderation: <Moderation />, settings: <Settings />, integrations: <Integrations />,
  }[section];

  return <div className={'studio-shell' + (compact ? ' compact' : '')}>
    <aside className="sidebar">
      <a className="brand-home" href="#" aria-label={t('Volver a la portada de StreamVox', 'Back to the StreamVox home page')}><Brand /></a>
      <nav ref={navRef} aria-label={t('Estudio', 'Studio')}>
        {nav.map(({ id, name, icon: Icon }) => <a href={route(id)} key={id} aria-current={section === id ? 'page' : undefined}><Icon size={19} /><span>{name}</span></a>)}
      </nav>
      <div className="sidebar-footer"><span className="side-status"><Activity size={15} />{hasVoice ? t('Voz disponible', 'Voice available') : t('Configurar voz', 'Set up voice')}</span>
        <a href="#" className="back"><ArrowLeft size={15} />{t('Portada', 'Home')}</a></div>
    </aside>
    <div className="studio-body">
      <header className="studio-top"><span><Radio size={16} />{t('Estudio local', 'Local studio')}<ChevronRight size={13} className="breadcrumb-detail" /><span className="breadcrumb-detail">{nav.find(item => item.id === section)?.name}</span></span>
        <div><button className="icon" aria-label={t('Modo compacto', 'Compact mode')} title={t('Modo compacto', 'Compact mode')} aria-pressed={compact} onClick={() => prefs({ compact: !compact })}>{compact ? <Maximize2 size={17} /> : <Minimize2 size={17} />}</button><Locale /></div>
      </header>
      <main className={section === 'dashboard' ? 'studio-main dashboard-main' : 'studio-main'} id="studio-main">{pane}</main>
    </div>
    <Player />
  </div>;
}

function Dashboard() {
  const t = useCopy();
  const s = useStudio();
  const blocked = s.chat.filter(item => item.reason).length;
  const available = currentVoices(s).filter(voice => voice.installed && canUseInChat(voice)).length;
  const channels = [
    ...(s.twitch?.state === 'connected' ? [{ platform: 'Twitch', name: s.twitch.channel }] : []),
    ...(s.kick?.state === 'connected' ? [{ platform: 'Kick', name: s.kick.channel }] : []),
  ];
  const tiktokConnected = s.tiktok?.state === 'connected';
  return <>
    <section className="studio-hero">
      <LiquidArt paused />
      <div><h1>{t('Panel de control', 'Dashboard')}</h1><p>{t('Prueba cómo suena tu chat y ajusta qué mensajes llegan a la cola.', 'Hear how your chat sounds and choose which messages go to the queue.')}</p></div>
      <div className="studio-sources">
        {channels.map(channel => <span className="status-badge on" key={channel.platform}><span className="status-dot" />{channel.platform} · #{channel.name}</span>)}
        {tiktokConnected && <span className="status-badge on"><span className="status-dot" />TikTok LIVE · TikFinity</span>}
        {((!channels.length && !tiktokConnected) || s.simulating) && <span className={'status-badge ' + (s.simulating ? 'on' : '')}>
          <span className="status-dot" />{s.simulating ? t('Simulador en marcha', 'Simulator running') : t('Simulador manual', 'Manual simulator')}
        </span>}
      </div>
    </section>
    <div className="meters" aria-label={t('Actividad de sesión', 'Session activity')}>
      <div><MessageSquare size={18} /><span>{t('Mensajes recientes', 'Recent messages')}</span><strong>{s.chat.length}</strong></div>
      <div><ShieldCheck size={18} /><span>{t('Bloqueados', 'Blocked')}</span><strong>{blocked}</strong></div>
      <div><AudioLines size={19} /><span>{t('Voces disponibles', 'Voices available')}</span><strong>{available}</strong></div>
    </div>
    <div className="dashboard-grid"><Chat /><Queue /></div>
  </>;
}

function ChatActivity({ message }: { message: TikTokActivity }) {
  const t = useCopy();
  const isGift = message.metadata.event === 'gift';
  const Icon = isGift ? Gift : UserPlus;
  const gift = isGift ? message.metadata.gift : undefined;
  const quantity = gift && (message.metadata.count ?? 1) > 1 ? message.metadata.count : undefined;
  return <li className={`chat-event chat-event--${message.metadata.event}`}>
    <span className="chat-event-icon" aria-hidden="true"><Icon size={21} /></span>
    <div className="chat-event-content">
      <div className="chat-event-meta">
        <span className="chat-event-kind">{isGift ? t('Regalo recibido', 'Gift received') : t('Nuevo seguidor', 'New follower')}</span>
        <span className="chat-event-platform"><PlatformMark platform="tiktok" />TikTok LIVE</span>
      </div>
      <strong className="chat-event-user">{message.user}</strong>
      <p className="chat-event-detail">{gift ? <>{t('Envió', 'Sent')} <b>{gift}</b></> : message.text}</p>
    </div>
    {quantity && <span className="chat-event-count">×{quantity}</span>}
  </li>;
}

function Chat() {
  const t = useCopy();
  const s = useStudio();
  const { chat, receive, simulate: cycle, simulating, language, clearTestChat } = s;
  const feedRef = useRef<HTMLDivElement>(null);
  const atLatest = useRef(true);
  useLayoutEffect(() => {
    const feed = feedRef.current;
    if (feed && (atLatest.current || feed.scrollHeight <= feed.clientHeight + 4)) {
      feed.scrollTop = feed.scrollHeight;
      atLatest.current = true;
    }
  }, [chat]);
  const [form, update] = useState({ text: '', user: '', platform: 'twitch' as Platform, language: '', role: 'viewer' as Role, priority: false });
  const roleNames = { viewer: t('Espectador', 'Viewer'), subscriber: t('Suscriptor', 'Subscriber'), mod: t('Moderador', 'Moderator') };
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!form.text.trim()) return;
    receive(simulate(form.text, form.user, form.platform, form.language || language, form.role, form.priority));
    update({ ...form, text: '' });
  };
  return <section className="panel chat-panel" aria-labelledby="chat-title">
    <header className="panel-heading"><div><h2 id="chat-title"><MessageSquare size={20} />{t('Chat del estudio', 'Studio chat')}</h2>
      <p>{t('Recibe el chat en directo o prueba el simulador.', 'Receive live chat or try the simulator.')}</p></div>
      <div className="chat-actions">
        <button className="button secondary small-button" onClick={() => cycle()}>
          {simulating ? <Square size={14} /> : <Radio size={15} />}{simulating ? t('Detener', 'Stop') : t('Generar chat', 'Generate chat')}
        </button>
        {!simulating && <button type="button" className="button secondary small-button" onClick={() => cycle('crowd')}
          title={t('Simular a 64 espectadores', 'Simulate 64 viewers')}>{t('Chat concurrido', 'Busy chat')}</button>}
        <button type="button" className="button secondary small-button" onClick={clearTestChat}
          title={t('Detener el simulador y borrar solo las pruebas', 'Stop the simulator and clear test messages only')}
          disabled={!simulating && !s.track?.testChat && !s.previous?.testChat &&
            !chat.some(item => item.message.source === 'simulator') && !s.queue.some(item => item.message.source === 'simulator')}>
          <Trash2 size={14} />{t('Limpiar pruebas', 'Clear tests')}
        </button>
      </div></header>
    <div ref={feedRef} onScroll={({ currentTarget: feed }) => {
      atLatest.current = feed.scrollHeight - feed.clientHeight - feed.scrollTop <= 4;
    }}
      className="chat-feed" role="log" aria-label={t('Mensajes del estudio', 'Studio messages')} tabIndex={chat.length ? 0 : undefined}>
      {!chat.length ? <div className="empty"><MessageSquare size={28} /><strong>{t('Esperando el primer mensaje', 'Waiting for the first message')}</strong><p>{t('Escribe abajo para probar tu regla de voz.', 'Type below to try your voice rules.')}</p></div> :
        <ul className="feed-list">{chat.map(({ message, authorColor, reason, speech }) => isTikTokActivity(message)
          ? <ChatActivity key={message.id} message={message} />
          : <li key={message.id} className={reason ? 'blocked' : ''} style={{ '--chat-author': authorColor } as CSSProperties}>
          <span className="avatar" aria-hidden="true">{Array.from(message.user).slice(0, 2).join('').toUpperCase()}</span>
          <div className="utterance"><div className="message-meta">
            <span className="chat-author"><PlatformMark platform={message.platform} /><strong>{message.user}</strong></span>
            <small>{message.source === 'simulator' ? t('Simulador', 'Simulator') + ' · ' : ''}{platformName[message.platform]} · {message.language.toUpperCase()}</small>
          </div>
            <p className="chat-message">{message.text}</p>{reason ? <span className="decision"><ShieldCheck size={13} />{reasonText(reason, t)}</span> :
              speech && speech !== message.text && <span className="decision"><AudioLines size={13} />{speech}</span>}</div>
        </li>)}</ul>}
    </div>
    <form className="chat-form" onSubmit={send}>
      <div className="compose"><input aria-label={t('Mensaje de chat', 'Chat message')} placeholder={t('Escribe un mensaje simulado…', 'Write a simulated message…')} maxLength={500} required value={form.text} onChange={event => update({ ...form, text: event.target.value })} />
        <button type="submit" className="icon play" aria-label={t('Enviar mensaje', 'Send message')} disabled={!form.text.trim()}><Send size={18} /></button></div>
      <details><summary>{t('Plataforma, usuario e idioma', 'Platform, user and language')}</summary>
        <div className="compose-settings">
          <label>{t('Usuario', 'User')}<input value={form.user} maxLength={32} placeholder={t('Invitado', 'Guest')} onChange={event => update({ ...form, user: event.target.value })} /></label>
          <label>{t('Fuente simulada', 'Simulated source')}<select value={form.platform} onChange={event => update({ ...form, platform: event.target.value as Platform })}>
            {platforms.map(platform => <option value={platform} key={platform}>{platformName[platform]}</option>)}</select></label>
          <label>{t('Idioma del mensaje', 'Message language')}<select value={form.language || language} onChange={event => update({ ...form, language: event.target.value })}>
            {chatLanguages(s, form.language || language).map(code => <option key={code} value={code}>{displayLanguage(code, language)}</option>)}
          </select></label>
          <label>{t('Rol', 'Role')}<select value={form.role} onChange={event => update({ ...form, role: event.target.value as Role })}>{roles.map(role => <option value={role} key={role}>{roleNames[role]}</option>)}</select></label>
          <label className="checkbox"><input type="checkbox" checked={form.priority} onChange={event => update({ ...form, priority: event.target.checked })} />{t('Evento destacado', 'Highlighted event')}</label>
        </div>
      </details>
    </form>
  </section>;
}

function Queue() {
  const t = useCopy();
  const s = useStudio();
  const live = s.elevenAuthorization;
  const cloud = s.chatEngine === 'elevenlabs';
  const credits = new Intl.NumberFormat(s.language === 'es' ? 'es-MX' : 'en-US');
  return <section className="panel queue-panel" aria-labelledby="queue-title">
    <header className="panel-heading"><div><h2 id="queue-title"><ListMusic size={21} />{t('Cola de voz', 'Voice queue')}</h2><p>{s.queue.length} / {s.limit} {t('en espera', 'waiting')}</p></div>
      <button className="icon" aria-label={t('Vaciar cola', 'Clear queue')} title={t('Vaciar cola', 'Clear queue')} disabled={!s.queue.length} onClick={s.clear}><Trash2 size={18} /></button></header>
    <div className="queue-auto">
      <label className="checkbox"><input type="checkbox" checked={s.auto} disabled={s.muted} onChange={event => s.setAuto(event.target.checked)} />{t('Reproducción automática', 'Autoplay')}</label>
      <label className="checkbox"><input type="checkbox" checked={s.readUserName} onChange={event => s.prefs({ readUserName: event.target.checked })} />
        {t('Leer nombre del usuario', 'Read username first')}</label>
      <label className="queue-voice-mode">{t('Motor del chat', 'Chat engine')}
        <select value={s.chatEngine} onChange={event => {
          const value = event.target.value;
          s.setChatEngine(value === 'elevenlabs' || value === 'piper' ? value : 'configured');
        }}>
          <option value="configured">{t('Voces configuradas', 'Configured voices')}</option>
          <option value="piper">Piper</option>
          <option value="elevenlabs" disabled={!live?.active}>ElevenLabs</option>
        </select>
      </label>
      {live && <p className="hint">{t('ElevenLabs · ', 'ElevenLabs · ') + (live.active ? t('autorizado', 'authorized') : t('en pausa', 'paused'))} {' · '}
        {t('Saldo disponible estimado ', 'Estimated available credits ') + credits.format(live.remaining)} {' · '}
        {t('Reservados ', 'Reserved ') + credits.format(live.reservedCredits) + '/' + credits.format(live.creditLimit)}
        {s.elevenFallback && t(' · Respaldo Piper', ' · Piper fallback')}</p>}
      {s.elevenNotice && <p className="library-notice" role="status">{errorText(s.elevenNotice, t)}</p>}
      {cloud ? <p className="hint">{t('Voz del chat · ', 'Chat voice · ') + s.elevenVoice?.name}</p> : <label className="queue-voice-mode">{t('Voz del chat', 'Chat voice')}
        <select value={s.voiceMode} onChange={event => s.prefs({ voiceMode: event.target.value === 'shuffle' ? 'shuffle' : 'fixed' })}
          aria-describedby={s.voiceMode === 'shuffle' ? 'queue-voice-hint' : undefined}>
          <option value="fixed">{t('Una voz configurada', 'One configured voice')}</option>
          <option value="shuffle">{t('Todas en orden aleatorio', 'Shuffle all voices')}</option>
        </select>
      </label>}
      {!cloud && s.voiceMode === 'shuffle' && <p className="hint" id="queue-voice-hint">{t('Alterna las voces disponibles para el idioma y la salida. Las asignaciones tienen prioridad.',
        'Rotate through voices for the message language and output. Voice assignments take priority.')}</p>}
    </div>
    {s.queue.length ? <ol className="queue-list" tabIndex={0} aria-labelledby="queue-title">{s.queue.map(({ message, text, authorColor }) => <li key={message.id} style={{ '--chat-author': authorColor ?? chatAuthorColor(message) } as CSSProperties}>
      <span><span className="chat-author"><PlatformMark platform={message.platform} describe /><strong>{message.user}</strong></span><small>{text}</small>
        {cloud && live && <small className="hint">{(() => {
          const length = (s.readUserName ? announceAuthor(message.user, text, s.rules.words) : text).length;
          return length > live.maxLength ? t('Supera el máximo para ElevenLabs', 'Above the ElevenLabs length limit')
            : '≈ ' + credits.format(length * live.estimatedRate) + t(' créditos', ' credits');
        })()}</small>}</span>
      <button className="icon small" aria-label={t('Quitar mensaje de ', 'Remove message by ') + message.user} onClick={() => s.remove(message.id)}><X size={17} /></button></li>)}</ol> :
      <div className="empty"><ListMusic size={28} /><strong>{t('La cola está vacía', 'Queue is empty')}</strong><p>{t('Los mensajes que pasen la moderación aparecerán aquí.', 'Messages that pass moderation will appear here.')}</p></div>}
    <div className="panel-footer"><a className="text-link" href="#studio/moderation"><ShieldCheck size={16} />{t('Editar filtros', 'Edit filters')}</a>
      <a className="text-link" href="#studio/voices"><ArrowDownLeft size={16} />{t('Elegir voz', 'Pick a voice')}</a></div>
  </section>;
}

function Integrations() {
  const t = useCopy();
  const { modelStatus, browser, latency, latencyDetail } = useStudio();
  const timings: [string, number | undefined][] = latencyDetail ? [
    [t('Moderación', 'Moderation'), latencyDetail.moderation],
    [t('Espera en cola', 'Queue wait'), latencyDetail.queue],
    [t('Respuesta del servicio', 'Service response'), latencyDetail.request],
    [t('Síntesis en el servicio', 'Service synthesis'), latencyDetail.engine],
    [t('Inicio del motor', 'Engine startup'), latencyDetail.startup],
    [t('Carga del modelo', 'Model load'), latencyDetail.load],
    [t('Preparación de la voz', 'Voice preparation'), latencyDetail.prompt],
    [t('Generación de audio', 'Audio generation'), latencyDetail.generate],
    [t('Decodificación', 'Decoding'), latencyDetail.decode],
    [t('Inicio confirmado en OBS', 'Start confirmed by OBS'), latencyDetail.obsStart],
    [t('Intervalo entre mensajes', 'Gap between messages'), latencyDetail.gap],
  ] : [];
  return <>
    <PageTitle title={t('Integraciones y diagnóstico', 'Integrations and diagnostics')} description={t('Conecta tu chat y configura la salida de voz para el directo.', 'Connect your chat and set up the voice output for your stream.')} />
    <TwitchPanel />
    <KickPanel />
    <TikTokPanel />
    <ObsPanel />
    <AudioMixer />
    <section className="panel rows-panel"><h2>{t('Estado local', 'Local status')}</h2>
      <dl className="data-list">
        <div><dt>Piper</dt><dd>{modelStatus?.installed ? t('Voz local instalada', 'Local voice installed') : modelStatus ? t('Servicio activo · modelo pendiente', 'Service online · model pending') : t('Servicio sin iniciar', 'Service offline')}</dd></div>
        <div><dt>Piper</dt><dd>{modelStatus?.piperAvailable ? t('Motor disponible', 'Engine available') : t('Motor sin instalar', 'Engine unavailable')}</dd></div>
        <div><dt>Web Speech</dt><dd>{browser.length} {t('voces locales', 'local voices')}</dd></div>
        <div><dt>{t('Preparación hasta enviar a la salida', 'Preparation to output handoff')}</dt>
          <dd>{latency === null ? t('Sin medición', 'No measurement') : latency + ' ms'}
            {latencyDetail?.cached && ' · ' + t('audio reutilizado', 'cached audio')}
            {latencyDetail?.prepared && ' · ' + t('audio preparado durante el mensaje anterior', 'audio prepared during the previous message')}</dd></div>
        {timings.map(([label, duration]) => duration !== undefined &&
          <div key={label}><dt>{label}</dt><dd>{Math.round(duration)} ms</dd></div>)}
      </dl>
    </section>
  </>;
}
