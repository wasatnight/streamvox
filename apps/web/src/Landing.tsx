import { useState } from 'react';
import { ArrowDown, AudioLines, Cpu, Github, Headphones, MessageCircle, Pause, Play, Radio, ShieldCheck, Square } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { Brand, LiquidArt } from '../../../packages/ui/Brand';
import { kokoroVoices } from '../../../packages/core/engines';
import { sample, useCopy } from './i18n';
import { useStudio } from './store';
import { Locale, Player, StudioLink } from './Shared';

export function Landing() {
  const t = useCopy();
  const s = useStudio();
  const [paused, setPaused] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const reduced = useReducedMotion();
  const voices = [...kokoroVoices(Boolean(s.modelStatus?.installed)), ...s.browser];
  const quickVoices = voices.filter(voice => voice.engine === 'kokoro').filter(voice => ['ef_dora', 'af_bella'].includes(voice.id));
  const ownText = text ?? sample(s.language);
  return <>
    <header className="site-header wrap">
      <a href="#" className="brand-home" aria-label="StreamVox by VoxTexto"><Brand /></a>
      <nav aria-label={t('Portada', 'Home')}>
        <a href="#demo">{t('Demostración', 'Demo')}</a>
        <a href="#voices">{t('Voces', 'Voices')}</a>
        <a href="#privacy">{t('Privacidad', 'Privacy')}</a>
      </nav>
      <div className="header-actions"><Locale /><StudioLink>{t('Abrir estudio', 'Open studio')}</StudioLink></div>
    </header>
    <main className="wrap landing">
      <section className="hero" aria-labelledby="hero-title">
        <LiquidArt paused={paused} />
        <motion.div className="hero-copy" initial={reduced ? false : { y: 12, opacity: .8 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: .55, ease: [.18, .85, .36, 1] }}>
          <h1 id="hero-title">{t('DEL CHAT', 'FROM CHAT')}<em>{t('A LA VOZ.', 'TO VOICE.')}</em></h1>
          <p>{sample(s.language)}</p>
          <div className="hero-actions"><StudioLink>{t('Abrir estudio', 'Open studio')}</StudioLink>
            <a className="button secondary" href="#demo"><Play size={16} />{t('Probar una voz', 'Try a voice')}</a></div>
        </motion.div>
        <div className={'hero-chat' + (paused ? ' frozen' : '')} aria-hidden="true">
          <span className="chat-chip"><MessageCircle size={16} /><span><b>LunaPixel</b>{t('¡Saludos al chat!', 'Hello, chat!')}</span></span>
          <span className="chat-chip"><AudioLines size={18} /><span><b>NebulaMX</b>{t('¡Ya empezó el directo!', 'The stream is on!')}</span></span>
        </div>
        {!reduced && <button className="animation-toggle icon" aria-label={paused ? t('Reanudar animación', 'Resume animation') : t('Pausar animación', 'Pause animation')} onClick={() => setPaused(!paused)}>
          {paused ? <Play size={17} /> : <Pause size={17} />}
        </button>}
      </section>
      <div className="platform-strip">
        <span><Radio size={18} />{t('Integraciones en la hoja de ruta', 'Integrations on the roadmap')}</span>
        <div>{['Twitch', 'Kick', 'TikTok LIVE'].map(name => <span key={name}>{name}</span>)}</div>
        <a href="#demo" className="icon" aria-label={t('Ir a la demostración', 'Go to demo')}><ArrowDown size={19} /></a>
      </div>
      <section className="landing-demo" id="demo">
        <div className="section-intro"><Headphones size={28} /><h2>{t('Dale voz a un mensaje', 'Give a message a voice')}</h2>
          <p>{t('Escribe una frase y escúchala con una voz local. Prueba después el flujo del chat en el estudio.', 'Write a line and hear it with a local voice. Then try the chat workflow in the studio.')}</p></div>
        <div className="demo-workbench">
          <label htmlFor="demo-text">{t('Texto de prueba', 'Sample text')}</label>
          <textarea id="demo-text" value={ownText} maxLength={500} rows={3} onChange={event => setText(event.target.value)} />
          <div className="demo-actions"><button className="button primary" disabled={s.state !== 'idle' || !ownText.trim()} onClick={() => s.preview({ title: t('Demostración', 'Demo'), text: ownText.trim(), language: s.language })}><Play size={17} />{t('Escuchar', 'Listen')}</button>
            <a href="#studio/voices" className="text-link">{t('Configurar voces', 'Set up voices')}</a></div>
          <Player embedded />
        </div>
      </section>
      <section id="voices" className="landing-voices">
        <div className="section-intro"><h2>{t('Voces en español e inglés', 'Voices in Spanish and English')}</h2>
          <p>{t('La biblioteca combina Kokoro con las voces locales que ofrece tu navegador.', 'The library combines Kokoro with the local voices exposed by your browser.')}</p></div>
        {quickVoices.map(voice => <div key={voice.id} className="landing-voice">
          <span className="track-icon"><AudioLines size={21} /></span><div><strong>{voice.name}</strong>
            <small>Kokoro · {voice.locale} · {voice.installed ? t('Instalada', 'Installed') : t('Modelo opcional', 'Optional model')}</small></div>
          {voice.installed ? s.track?.voice?.id === voice.id && s.track?.title === voice.name ?
            <button className="icon" aria-label={t('Detener muestra ', 'Stop sample ') + voice.name} title={s.state === 'loading' ? t('Sintetizando…', 'Synthesizing…') : t('Detener muestra', 'Stop sample')} onClick={s.skip}><Square size={17} /></button> :
            <button className="icon" disabled={s.state !== 'idle'} aria-label={t('Escuchar ', 'Listen to ') + voice.name} onClick={() => s.preview({ title: voice.name, text: sample(voice.language), language: voice.language, voice })}><Play size={17} /></button>
            : <a className="text-link" href="#studio/voices">{t('Configurar', 'Set up')}</a>}
        </div>)}
      </section>
      <section className="privacy-section" id="privacy">
        <div><Cpu size={26} /><h2>{t('Tu voz se genera aquí', 'Speech is generated here')}</h2><p>{t('Kokoro sintetiza en tu equipo después de instalar el modelo opcional. Las voces del navegador se limitan a las que declaran procesamiento local.', 'Kokoro runs on your device after the optional model is installed. Browser voices are limited to those that declare local processing.')}</p></div>
        <div><ShieldCheck size={26} /><h2>{t('Tu chat queda en sesión', 'Your chat stays in the session')}</h2><p>{t('Los filtros se aplican antes de generar audio. Se guardan tus preferencias. El historial y la cola se descartan al recargar.', 'Filters run before generating audio. Your preferences are saved. History and queue are discarded on reload.')}</p></div>
        <div><Github size={26} /><h2>{t('Código Apache-2.0', 'Apache-2.0 code')}</h2><p>{t('El código local se entrega con licencia abierta y documentación para revisar cómo funciona.', 'The local code ships with an open license and documentation so you can review how it works.')}</p></div>
      </section>
    </main>
    <footer className="site-footer wrap"><Brand /><a href="#studio">{t('Abrir estudio', 'Open studio')}</a></footer>
  </>;
}
