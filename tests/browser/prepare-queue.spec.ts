import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const local = 'http://127.0.0.1:4793';
const cors = {
  'Access-Control-Allow-Origin': 'http://127.0.0.1:5183',
  'Access-Control-Allow-Headers': 'Content-Type, X-StreamVox',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE',
};

function wave(milliseconds: number) {
  const frames = milliseconds * 24;
  const pcm = Buffer.alloc(44 + frames * 2);
  pcm.write('RIFF', 0); pcm.writeUInt32LE(pcm.length - 8, 4);
  pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16);
  pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22); pcm.writeUInt32LE(24000, 24);
  pcm.writeUInt32LE(48000, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34);
  pcm.write('data', 36); pcm.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) pcm.writeInt16LE(Math.round(Math.sin(i * Math.PI / 40) * 3400), 44 + i * 2);
  return pcm;
}

type Spoken = { text: string; prepared: boolean; voice: string };
type Timing = { at: number; duration: number };

async function setup(page: Page, speech: (event: Spoken) => Promise<Buffer | null>) {
  const audioStarted: Spoken[] = [];
  await page.addInitScript(() => {
    if (window.speechSynthesis) Object.defineProperty(window.speechSynthesis, 'getVoices', { value: () => [] });
    const samples: Timing[] = [];
    Object.assign(window, { playbackStarts: samples });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      samples.push({ at: performance.now(), duration: (this.buffer?.duration ?? 0) * 1000 });
      return start.apply(this, args);
    };
  });
  await page.route(local + '/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({ headers: cors, status: 204 });
    if (url.pathname === '/v1/status') return route.fulfill({
      headers: cors, json: { installed: true, downloading: false, received: 0, total: 1, error: null },
    });
    if (url.pathname === '/v1/voice-catalog') return route.fulfill({
      headers: cors, json: [
        { id: 'ef_dora', name: 'Dora', engine: 'piper', language: 'es', locale: 'es', installed: true, origin: '' },
        { id: 'em_alex', name: 'Alex', engine: 'piper', language: 'es', locale: 'es', installed: true, origin: '' },
        { id: 'em_santa', name: 'Santa', engine: 'piper', language: 'es', locale: 'es', installed: true, origin: '' },
        { id: 'af_bella', name: 'Bella', engine: 'piper', language: 'en', locale: 'en', installed: true, origin: '' },
      ],
    });
    if (url.pathname === '/v1/speech') {
      const { text, voice } = request.postDataJSON();
      const event = { text, voice, prepared: url.searchParams.get('prefetch') === 'true' };
      audioStarted.push(event);
      const audio = await speech(event);
      try {
        if (audio) await route.fulfill({ headers: cors, body: audio, contentType: 'audio/wav' });
        else await route.fulfill({ headers: cors, status: 409, json: { detail: 'busy' } });
      } catch (error) {
        if (page.isClosed()) return;
        throw error;
      }
      return;
    }
    return route.fulfill({ headers: cors, status: 404 });
  });
  await page.goto('/#studio');
  await expect(page.getByText('Voz disponible')).toBeAttached();
  return {
    sends: audioStarted,
    timings: () => page.evaluate(() => (window as unknown as { playbackStarts: Timing[] }).playbackStarts),
    publish: async (text: string) => {
      await page.getByRole('textbox', { name: 'Mensaje de chat' }).fill(text);
      await page.getByRole('button', { name: 'Enviar mensaje' }).click();
    },
  };
}

test('uses the next prepared WAV once and shortens the gap at the real Web Audio player', async ({ page, context }) => {
  async function run(target: Page, enabled: boolean) {
    const studio = await setup(target, async event => {
      if (event.prepared && !enabled) return null;
      await new Promise(resolve => setTimeout(resolve, 720));
      return wave(event.text.startsWith('Primero') ? 1500 : 350);
    });
    await studio.publish('Primero está sonando el chat.');
    await studio.publish('Segundo mensaje de la cola.');
    await target.getByRole('checkbox', { name: 'Reproducción automática' }).check();
    await expect.poll(async () => (await studio.timings()).length).toBe(2);
    const [first, second] = await studio.timings();
    const requests = studio.sends.filter(item => item.text.startsWith('Segundo'));
    expect(requests.map(item => item.prepared)).toEqual(enabled ? [true] : [true, false]);
    return second.at - first.at - first.duration;
  }

  const baseline = await run(page, false);
  await page.close();
  const prepared = await context.newPage();
  const gap = await run(prepared, true);
  expect(baseline - gap).toBeGreaterThan(470);
  await prepared.getByRole('link', { name: 'Integraciones' }).click();
  await expect(prepared.getByText('Intervalo entre mensajes')).toBeVisible();
  await expect(prepared.getByText(/audio preparado durante el mensaje anterior/)).toBeVisible();
  test.info().annotations.push({ type: 'gap in ms with controlled 720 ms synthesis', description: JSON.stringify({ baseline, gap }) });
});

test('discards preparation when a message is removed or the spoken author setting changes', async ({ page }) => {
  const studio = await setup(page, async event => {
    if (event.text.startsWith('Primero')) return wave(3500);
    await new Promise(resolve => setTimeout(resolve, 180));
    return wave(450);
  });
  const mode = page.getByRole('combobox', { name: 'Voz del chat' });
  await mode.selectOption('shuffle');
  await studio.publish('Primero suena este mensaje de prueba.');
  await studio.publish('Descartado por el operador.');
  await studio.publish('Siguiente voz correcta.');
  await page.getByRole('checkbox', { name: 'Reproducción automática' }).check();
  await expect.poll(() => studio.sends.some(item => item.prepared && item.text.startsWith('Descartado'))).toBe(true);
  await page.locator('.queue-list li').filter({ hasText: 'Descartado por el operador.' }).getByRole('button').click();
  await expect.poll(() => studio.sends.some(item => item.prepared && item.text.startsWith('Siguiente'))).toBe(true);
  await page.getByRole('checkbox', { name: 'Leer nombre del usuario' }).check();
  await expect.poll(() => studio.sends.some(item => item.prepared && item.text === 'Invitado. Siguiente voz correcta.')).toBe(true);
  await expect.poll(async () => (await studio.timings()).length).toBe(2);
  expect(studio.sends.map(item => [item.text, item.prepared])).toEqual([
    ['Primero suena este mensaje de prueba.', false],
    ['Descartado por el operador.', true],
    ['Siguiente voz correcta.', true],
    ['Invitado. Siguiente voz correcta.', true],
  ]);
  expect(studio.sends[0].voice).not.toBe(studio.sends[3].voice);
});

test('drops a ready WAV if its queued message expires before playback', async ({ page }) => {
  await page.addInitScript(() => {
    const now = Date.now.bind(Date);
    let offset = 0;
    Date.now = () => now() + offset;
    Object.assign(window, { advanceQueueClock: () => { offset += 46_000; } });
  });
  const studio = await setup(page, async event => wave(event.prepared ? 350 : 3200));
  await studio.publish('Primero se reproduce esta frase.');
  await studio.publish('Esta frase caduca antes de su turno.');
  await page.getByRole('checkbox', { name: 'Reproducción automática' }).check();
  await expect.poll(() => studio.sends.some(item => item.prepared)).toBe(true);
  await page.evaluate(() => (window as unknown as { advanceQueueClock: () => void }).advanceQueueClock());
  await expect(page.getByText('La cola está vacía')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Reproductor' }).getByText('En espera', { exact: true })).toBeVisible();
  expect(await studio.timings()).toHaveLength(1);
  expect(studio.sends).toHaveLength(2);
});

test('emergency mute holds the queue and invalidates audio prepared for a previous voice', async ({ page }) => {
  const studio = await setup(page, async event => wave(event.text.startsWith('Primero') ? 4500 : 500));
  await studio.publish('Primero se reproduce el mensaje con Dora.');
  await studio.publish('Este mensaje esperará la nueva voz.');
  await page.getByRole('checkbox', { name: 'Reproducción automática' }).check();
  await expect.poll(() => studio.sends.some(item => item.prepared && item.voice === 'ef_dora')).toBe(true);

  const mute = page.getByRole('button', { name: 'Silencio de emergencia' });
  await mute.click();
  await expect(mute).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('checkbox', { name: 'Reproducción automática' })).not.toBeChecked();
  await expect(page.locator('.queue-list')).toContainText('Este mensaje esperará la nueva voz.');

  await page.getByRole('link', { name: 'Biblioteca de voces' }).click();
  const alex = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Alex', exact: true }) });
  await alex.getByRole('button', { name: 'Usar voz' }).click();
  await page.getByRole('link', { name: 'Panel de control' }).click();
  await expect(page.getByRole('button', { name: 'Reproducir cola' })).toBeDisabled();
  expect(await studio.timings()).toHaveLength(1);

  await mute.click();
  await page.getByRole('button', { name: 'Reproducir cola' }).click();
  await expect.poll(async () => (await studio.timings()).length).toBe(2);
  expect(studio.sends.at(-1)).toEqual({
    text: 'Este mensaje esperará la nueva voz.', prepared: false, voice: 'em_alex',
  });
});
