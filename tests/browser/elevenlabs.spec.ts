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
  await page.getByText('ElevenLabs · Chat y muestras', { exact: true }).click();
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

test('authorized chat uses ElevenLabs in order, then falls back to Piper without resending', async ({ page }, testInfo) => {
  const base = '/v1/voice-apis/elevenlabs';
  const session = { authorization: 'mock-authorization', active: true, reason: null as string | null,
    voice: voice.id, creditLimit: 300, maxLength: 120, reservedCredits: 0, estimatedUsed: 0,
    remaining: 800, estimatedRate: .5 };
  const { authorization, ...status } = session;
  const requests: { text: string; engine: string; messageId?: string; clip: string | null }[] = [];
  const played: string[] = [];
  const feeds = { twitch: [] as string[], kick: [] as string[], tiktok: [] as string[] };
  let connected = false;
  let authorized = false;
  let reject = false;
  const obs = { enabled: true, attached: true, feedback: null };
  await page.addInitScript(() => {
    localStorage.setItem('streamvox-prefs-v1', JSON.stringify({
      version: 1, state: { tiktokExperimental: true, rules: { globalSeconds: 0, userSeconds: 0 } },
    }));
  });
  await page.route(local + '/**', route => {
    const request = route.request();
    const url = new URL(request.url());
    const post = request.method() === 'POST';
    const respond = (json: object, code = 200) => route.fulfill({ status: code, headers, json });
    if (request.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    const platform = /^\/v1\/(twitch|kick|tiktok)\/status$/.exec(url.pathname)?.[1] as keyof typeof feeds | undefined;
    if (platform) {
      const entries = feeds[platform];
      const after = Number(url.searchParams.get('after') ?? 0);
      return respond({ state: 'connected', configured: true, account: platform, channel: 'canal', error: null,
        epoch: 'live-test', cursor: entries.length, events: entries.slice(after).map((text, index) => ({
          id: platform + '-' + (after + index), source: platform, platform, channel: 'canal',
          user: 'Persona ' + platform, roles: ['viewer'], text, date: Date.now(), language: 'es',
          metadata: { event: 'chat' },
        })) });
    }
    switch (url.pathname) {
      case '/v1/status': return respond({ installed: true, piperAvailable: true, elevenlabsConfigured: connected });
      case '/v1/voice-catalog': return respond([{ engine: 'piper', id: 'es_MX-ald-medium', name: 'Ald',
        locale: 'es-MX', language: 'es', installed: true, commercial: 'per-license', license: null,
        origin: 'https://huggingface.co/rhasspy/piper-voices' }]);
      case base + '/session':
        connected = Boolean(request.postDataJSON().key);
        if (!connected) authorized = false;
        return respond({ configured: connected });
      case base + '/credits': return respond({ remaining: status.remaining, limit: 1000 });
      case base + '/catalog': return respond({ voices: [{ ...voice, liveEligible: true, style: 'Narración' }], hasMore: false });
      case base + '/live':
        if (!post) return respond(authorized ? status : { active: false, reason: null });
        expect(request.postDataJSON()).toEqual({ voice: voice.id, creditLimit: 300, maxLength: 120, confirmed: true });
        authorized = true;
        return respond({ ...status, authorization });
      case base + '/live/stop':
        expect(request.postDataJSON().authorization).toBe(authorization);
        authorized = false;
        return respond({ active: false, reason: null });
      case '/v1/speech': {
        const clip = url.searchParams.get('clip');
        const body = request.postDataJSON();
        requests.push({ ...body, clip });
        if (body.engine === 'elevenlabs') {
          expect(authorized).toBe(true);
          expect(body).toMatchObject({ authorization, voice: voice.id, sample: false });
          expect(url.searchParams.has('prefetch')).toBe(false);
          if (reject) {
            status.active = false;
            status.reason = 'voice_api_offline';
            return respond({ detail: status.reason }, 503);
          }
          status.reservedCredits += body.text.length;
          status.remaining -= body.text.length;
          status.estimatedUsed += body.text.length / 2;
        } else {
          expect(body.authorization).toBeUndefined();
        }
        return clip ? route.fulfill({ headers, status: 204 }) : route.fulfill({ headers, body: audio, contentType: 'audio/wav' });
      }
      case '/v1/obs/status': return respond(obs);
      case '/v1/obs/playback': {
        const item = request.postDataJSON();
        if (item.route === 'obs' && item.state === 'playing') played.push(item.id);
        return respond({ ...obs, feedback: { state: 'ended', peak: 0, wave: [] } });
      }
      default: return respond({}, 404);
    }
  });
  await page.setViewportSize({ width: 430, height: 920 });
  await page.goto('/#studio/voices');
  await page.getByText('ElevenLabs · Chat y muestras', { exact: true }).click();
  await page.getByLabel('Clave de API de ElevenLabs').fill('mock-live-secret');
  await page.getByRole('button', { name: 'Conectar durante esta sesión' }).click();
  await page.getByRole('button', { name: 'Usar voz Voz de prueba' }).click();
  const authorize = page.getByRole('button', { name: 'Autorizar ElevenLabs para el chat' });
  await expect(authorize).toBeDisabled();
  await expect(page.getByText('Te quedan 800 de 1,000 créditos del plan')).toBeVisible();
  expect(requests).toHaveLength(0);
  await page.getByLabel('Usar Piper como respaldo', { exact: false }).check();
  await page.getByLabel('Autorizo enviar mensajes', { exact: false }).check();
  await authorize.click();
  await expect(page.getByRole('button', { name: 'Finalizar autorización de ElevenLabs' })).toBeVisible();
  const artifact = process.env.STREAMVOX_LIVE_CAPTURE === '1';
  if (artifact) await page.locator('.voice-api-panel').filter({ hasText: 'ElevenLabs en directo' })
    .screenshot({ path: testInfo.outputPath('elevenlabs-autorizacion.png') });

  await page.getByRole('link', { name: 'Panel de control' }).click();
  const engine = page.getByLabel('Motor del chat');
  await expect(engine).toHaveValue('elevenlabs');
  await expect(page.getByText('Voz del chat · Voz de prueba')).toBeVisible();
  const feed = page.getByRole('log');
  feeds.twitch.push('Chat de Twitch', '!comando', 'Chat de Twitch');
  await expect(feed.getByText('!comando')).toBeVisible();
  const queue = page.getByRole('list', { name: 'Cola de voz' });
  await expect(queue.locator('li')).toHaveCount(1);
  await expect(queue.getByText('≈ 7 créditos')).toBeVisible();
  if (artifact) await page.screenshot({ path: testInfo.outputPath('elevenlabs-cola-vertical.png'), fullPage: true });
  await page.getByLabel('Reproducción automática').check();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0]).toMatchObject({ engine: 'elevenlabs', text: 'Chat de Twitch', clip: null });

  await page.getByRole('link', { name: 'Biblioteca de voces' }).click();
  const eleven = page.locator('details').filter({ has: page.getByText('ElevenLabs · Chat y muestras', { exact: true }) });
  if (await eleven.getAttribute('open') === null) await eleven.locator('summary').click();
  await expect(page.getByLabel('Salida de la muestra')).toBeEnabled();
  await page.getByLabel('Salida de la muestra').selectOption('obs');
  await page.getByRole('link', { name: 'Panel de control' }).click();
  feeds.kick.push('Chat de Kick');
  await expect.poll(() => played.length).toBe(1);
  expect(requests[1]).toMatchObject({ engine: 'elevenlabs', text: 'Chat de Kick', clip: played[0] });
  feeds.tiktok.push('Chat de TikTok');
  await expect.poll(() => played.length).toBe(2);
  expect(requests[2]).toMatchObject({ engine: 'elevenlabs', text: 'Chat de TikTok', clip: played[1] });

  await engine.selectOption('piper');
  feeds.kick.push('Cambio manual a Piper');
  await expect.poll(() => played.length).toBe(3);
  expect(requests[3]).toMatchObject({ engine: 'piper', text: 'Cambio manual a Piper' });
  await engine.selectOption('elevenlabs');
  reject = true;
  feeds.twitch.push('Recuperación local');
  await expect(engine).toHaveValue('piper');
  await expect.poll(() => requests.filter(item => item.engine === 'piper').length).toBe(2);
  expect(requests.filter(item => item.text === 'Recuperación local').map(item => item.engine)).toEqual(['elevenlabs', 'piper']);
  expect(requests.filter(item => item.engine === 'elevenlabs').map(item => item.text))
    .toEqual(['Chat de Twitch', 'Chat de Kick', 'Chat de TikTok', 'Recuperación local']);
  expect(new Set(requests.filter(item => item.engine === 'elevenlabs').map(item => item.messageId)).size).toBe(4);
  const saved = await page.evaluate(() => JSON.stringify(localStorage));
  expect(saved).not.toContain('mock-live-secret');
  expect(saved).not.toContain(authorization);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(430);
});

