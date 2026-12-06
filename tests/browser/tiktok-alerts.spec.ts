import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const local = 'http://127.0.0.1:4783';
const cors = {
  'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
  'Access-Control-Allow-Headers': 'Content-Type, X-StreamVox',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE',
};

test('configures TikTok gifts and displays an alert with custom video and audio in the OBS source', async ({ page, context }) => {
  const defaults = { enabled: false, text: '', seconds: 6, volume: 65, video: null as string | null, audio: null as string | null };
  let gift = { ...defaults };
  let sent = false;
  const assets = new Map<string, Buffer>();
  await page.route(local + '/v1/**', async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() === 'OPTIONS') return route.fulfill({ headers: cors, status: 204 });
    if (pathname === '/v1/tiktok/alerts') return route.fulfill({ headers: cors, json: { follow: defaults, gift } });
    if (pathname === '/v1/tiktok/alerts/gift') {
      gift = { ...gift, ...request.postDataJSON() };
      return route.fulfill({ headers: cors, json: gift });
    }
    if (pathname.startsWith('/v1/tiktok/alerts/gift/media/')) {
      const slot = pathname.endsWith('/video') ? 'video' : 'audio';
      if (request.method() === 'POST') {
        assets.set(slot, request.postDataBuffer()!);
        gift[slot] = slot === 'video' ? 'WEBM' : 'WAV';
        return route.fulfill({ headers: cors, json: gift });
      }
      return route.fulfill({ headers: cors, body: assets.get(slot), contentType: slot === 'video' ? 'video/webm' : 'audio/wav' });
    }
    if (pathname === '/v1/obs/status') return route.fulfill({ headers: cors, json: { enabled: true, attached: true, feedback: null } });
    if (pathname === '/v1/obs/alert-test/gift') {
      sent = true;
      return route.fulfill({ headers: cors, status: 204 });
    }
    return route.fulfill({ headers: cors, status: 404 });
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/#studio/integrations');
  await page.getByText('Alertas de TikTok LIVE', { exact: true }).click();
  await page.getByLabel('Tipo de alerta').selectOption('gift');
  await page.getByLabel('Activar esta alerta en directo').check();
  await page.getByLabel('Mensaje de la alerta').fill('{usuario} · {regalo} ×{cantidad}');

  const video = Buffer.from(await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    const painter = canvas.getContext('2d')!;
    const stream = canvas.captureStream(20);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const fragments: Blob[] = [];
    const stopped = new Promise<void>(resolve => recorder.addEventListener('stop', () => resolve(), { once: true }));
    recorder.ondataavailable = event => fragments.push(event.data);
    recorder.start();
    for (let index = 0; index < 12; index++) {
      painter.fillStyle = index % 2 ? '#533963' : '#f09bd9';
      painter.fillRect(0, 0, canvas.width, canvas.height);
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    recorder.stop();
    await stopped;
    stream.getTracks().forEach(track => track.stop());
    return Array.from(new Uint8Array(await new Blob(fragments).arrayBuffer()));
  }));
  const sound = Buffer.alloc(44 + 48_000);
  sound.write('RIFF', 0); sound.writeUInt32LE(sound.length - 8, 4);
  sound.write('WAVEfmt ', 8); sound.writeUInt32LE(16, 16);
  sound.writeUInt16LE(1, 20); sound.writeUInt16LE(1, 22); sound.writeUInt32LE(24000, 24);
  sound.writeUInt32LE(48000, 28); sound.writeUInt16LE(2, 32); sound.writeUInt16LE(16, 34);
  sound.write('data', 36); sound.writeUInt32LE(48000, 40);
  await page.getByLabel('Video', { exact: true }).setInputFiles({ name: 'prueba.webm', mimeType: 'video/webm', buffer: video });
  await expect(page.getByRole('button', { name: 'Quitar video · WEBM' })).toBeVisible();
  await page.getByLabel('Sonido', { exact: true }).setInputFiles({ name: 'prueba.wav', mimeType: 'audio/wav', buffer: sound });
  await expect(page.getByRole('button', { name: 'Quitar sonido · WAV' })).toBeVisible();
  await page.getByRole('button', { name: 'Guardar alerta' }).click();
  await page.getByRole('button', { name: 'Vista previa' }).click();
  await expect(page.getByText('LunaPixel · Rosa ×3')).toBeVisible();
  await expect.poll(() => page.locator('.tiktok-alert-preview video').evaluate(element => (element as HTMLVideoElement).videoWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('button', { name: 'Probar en OBS' }).click();
  await expect.poll(() => sent).toBe(true);

  const source = await context.newPage();
  const staticFiles = { '/obs': 'index.html', '/obs.js': 'obs.js', '/obs.css': 'obs.css' };
  for (const [route, file] of Object.entries(staticFiles)) {
    const path = fileURLToPath(new URL('../../services/tts/obs_source/' + file, import.meta.url));
    await source.route(local + route, request => request.fulfill({ path }));
  }
  const alertID = 'b4eb642e-639a-46e7-8e79-e716fb662645';
  await source.route(local + '/obs/receiver', async route => {
    const ack = route.request().postDataJSON().alert;
    return route.fulfill({ json: { active: true, alert: ack ? null : {
      id: alertID, kind: 'gift', text: 'LunaPixel · Rosa ×3', seconds: 3, volume: 65, video: true, audio: true,
    } } });
  });
  await source.route(local + '/obs/alert-media/**', route => {
    const isVideo = new URL(route.request().url()).pathname.endsWith('/video');
    expect(route.request().headers().authorization).toBe('Bearer test-token');
    return route.fulfill({ body: isVideo ? video : sound, contentType: isVideo ? 'video/webm' : 'audio/wav' });
  });
  await source.goto(local + '/obs#test-token');
  await expect(source.locator('#live-alert')).toBeVisible();
  await expect(source.locator('#alert-text')).toHaveText('LunaPixel · Rosa ×3');
  await expect.poll(() => source.locator('#alert-audio').evaluate(element => (element as HTMLAudioElement).readyState)).toBeGreaterThan(1);
  await expect(source.locator('#live-alert')).toBeHidden({ timeout: 9000 });
});
