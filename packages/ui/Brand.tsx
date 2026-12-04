import { useEffect, useRef } from 'react';
import { audioMeter } from '../core/engines';
import { remoteSignal } from '../core/obs';

export function Brand() {
  return <span className="brand">
    <img src={import.meta.env.BASE_URL + 'brand/streamvox.svg'} alt="" width="42" height="42" />
    <span className="wordmark">Stream<span>Vox</span><small>by VoxTexto</small></span>
  </span>;
}

export function LiquidArt({ paused = false }: { paused?: boolean }) {
  return <div className={'liquid-art' + (paused ? ' frozen' : '')} aria-hidden="true">
    <div className="liquid-field" />
    <svg className="liquid-traces" viewBox="0 0 1200 450" preserveAspectRatio="none">
      {Array.from({ length: 20 }, (_, index) => {
        const y = 86 + index * 13;
        return <path key={index} d={`M-70 ${y} C170 ${y - 180} 260 ${y + 210} 500 ${y - 26} S 805 ${y + 189} 990 ${y - 20} S 1180 ${y - 190} 1290 ${y - 32}`} opacity={.25 + index / 72} />;
      })}
    </svg>
  </div>;
}

export function Waveform({ playing }: { playing: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext('2d');
    if (!element || !ctx) return;
    const data = new Uint8Array(128);
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let lastFrame = 0;
    const draw = (time: number) => {
      if (playing && !motion.matches && !document.hidden) frame = requestAnimationFrame(draw);
      if (time !== 0 && time - lastFrame < 32) return;
      lastFrame = time;
      ctx.clearRect(0, 0, element.width, element.height);
      ctx.strokeStyle = '#f995d2';
      ctx.lineWidth = 3;
      ctx.beginPath();
      const meter = playing && !motion.matches && audioMeter();
      if (meter) meter.getByteTimeDomainData(data);
      const wave = playing && !motion.matches ? remoteSignal()?.wave : undefined;
      for (let i = 0; i < data.length; i++) {
        const y = meter ? 18 + (data[i] - 128) / 128 * 17 : wave?.length ? 18 + wave[Math.floor(i * wave.length / data.length)] * 17 : 18;
        if (i === 0) ctx.moveTo(0, y);
        else ctx.lineTo(i / (data.length - 1) * element.width, y);
      }
      ctx.stroke();
    };
    const refresh = () => { cancelAnimationFrame(frame); draw(0); };
    motion.addEventListener('change', refresh);
    document.addEventListener('visibilitychange', refresh);
    refresh();
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener('change', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [playing]);
  return <canvas className="waveform" width="420" height="36" aria-hidden="true" ref={canvas} />;
}
