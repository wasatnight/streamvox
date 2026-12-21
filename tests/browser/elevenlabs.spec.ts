import { expect, test } from '@playwright/test';

const local = 'http://127.0.0.1:4793/v1';
const headers = {
  'Access-Control-Allow-Origin': 'http://127.0.0.1:5183',
  'Access-Control-Allow-Headers': 'Content-Type, X-StreamVox',
};
const sampleText = 'Tu comunidad nunca había sonado así.';
const voice = { id: 'test-voice', name: 'Voz de prueba', language: 'es', locale: 'es-MX',
  engine: 'elevenlabs', origin: '', previewOnly: true, installed: true, access: 'free',
  sampleText, estimatedCredits: Array.from(sampleText).length / 2 };
const audio = Buffer.alloc(44 + 24_000);
audio.write('RIFF');
audio.writeUInt32LE(audio.length - 8, 4);
audio.write('WAVEfmt ', 8);
audio.writeUInt32LE(16, 16);
[1, 1].forEach((n, i) => audio.writeUInt16LE(n, 20 + 2 * i));
audio.writeUInt32LE(24_000, 24);
audio.writeUInt32LE(48_000, 28);
audio.writeUInt16LE(2, 32);
audio.writeUInt16LE(16, 34);
audio.write('data', 36);
audio.writeUInt32LE(audio.length - 44, 40);

test('ElevenLabs sends only deliberate manual samples to desktop and OBS', async ({ page }) => {
  const synthesis: { sample: boolean; engine: string; text: string; clip: string | null }[] = [];
  const clips: string[] = [];
  let configured = false;
  let allowBalance = true;
  const attached = { enabled: true, attached: true, feedback: null };
  await page.route(local + '/**', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    switch (url.pathname) {
      case '/v1/status':
        return route.fulfill({ headers, json: { installed: true, elevenlabsConfigured: configured } });
      case '/v1/voice-catalog':
        return route.fulfill({ headers, json: [] });
      case '/v1/voice-apis/elevenlabs/session':
        configured = Boolean(request.postDataJSON().key);
        return route.fulfill({ headers, json: { configured } });
      case '/v1/voice-apis/elevenlabs/credits':
        return allowBalance ? route.fulfill({ headers, json: { remaining: 800 - synthesis.length * 18, limit: 1000 } }) :
          route.fulfill({ headers, status: 502, json: { detail: 'elevenlabs_balance_permission' } });
      case '/v1/voice-apis/elevenlabs/catalog':
        if (url.searchParams.get('cursor') === 'next') {
          return route.fulfill({ headers, json: { voices: [{ ...voice, id: 'second', name: 'Otra voz gratuita' }], hasMore: false } });
        }
        return route.fulfill({ headers, json: {
          voices: [voice, { ...voice, id: 'paid', name: 'Voz de pago', access: 'paid' }],
          hasMore: true, cursor: 'next',
        } });
      case '/v1/speech': {
        const clip = url.searchParams.get('clip');
        synthesis.push({ ...request.postDataJSON(), clip });
        return clip ? route.fulfill({ headers, status: 204 }) : route.fulfill({ headers, body: audio, contentType: 'audio/wav' });
      }
      case '/v1/obs/status':
        return route.fulfill({ headers, json: attached });
      case '/v1/obs/playback': {
        const item = request.postDataJSON();
        if (item.route === 'obs' && item.state === 'playing') clips.push(item.id);
        return route.fulfill({ headers, json: { ...attached, feedback: { state: 'ended', peak: 0, wave: [] } } });
      }
      default:
        return route.fulfill({ headers, status: 404 });
    }
  });
  await page.setViewportSize({ width: 430, height: 920 });
  await page.goto('/#studio/voices');
  await page.getByText('ElevenLabs · Muestras manuales', { exact: true }).click();
  await page.getByLabel('Clave de API de ElevenLabs').fill('test-session-only');
  await page.getByRole('button', { name: 'Conectar durante esta sesión' }).click();
  const listen = page.getByRole('button', { name: 'Escuchar Voz de prueba' });
  await expect(listen).toBeEnabled();
  await expect(page.getByText(/Plan gratuito · usa créditos/)).toBeVisible();
  await expect(page.getByText('Te quedan 800 de 1,000 créditos del plan')).toBeVisible();
  await expect(listen).toHaveAccessibleDescription('≈ 18 créditos por muestra');
  await expect(page.getByRole('button', { name: 'Escuchar Voz de pago' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Agregar a mis voces' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Más resultados de ElevenLabs' }).click();
  await expect(page.getByRole('button', { name: 'Escuchar Otra voz gratuita' })).toBeVisible();
  expect(synthesis).toHaveLength(0);
  await listen.click();
  await expect.poll(() => synthesis.length).toBe(1);
  await expect(page.getByText('Te quedan 782 de 1,000 créditos del plan')).toBeVisible();
  await expect(listen).toBeEnabled();
  await page.getByLabel('Salida de la muestra').selectOption('obs');
  await expect(listen).toBeEnabled();
  await listen.click();
  await expect.poll(() => clips.length).toBeGreaterThan(0);
  expect(synthesis[0]).toMatchObject({ engine: 'elevenlabs', sample: true, clip: null });
  expect(synthesis[1]).toMatchObject({ engine: 'elevenlabs', sample: true, clip: clips[0] });
  expect(synthesis[1].text).toBe(sampleText);
  expect(synthesis[0].text).toBe(sampleText);
  await expect(page.getByText('Te quedan 764 de 1,000 créditos del plan')).toBeVisible();
  allowBalance = false;
  await page.getByRole('button', { name: 'Actualizar saldo' }).click();
  await expect(page.getByText(/Activa User → Access/)).toBeVisible();
  await expect(listen).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(430);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('test-session-only');
});

