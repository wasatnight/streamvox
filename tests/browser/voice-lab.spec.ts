import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('library shuffle shares the queue setting and Voice Lab records three clips', async ({ page }) => {
  const endpoint = 'http://127.0.0.1:4783/v1/';
  const headers = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
    'Access-Control-Allow-Headers': 'Content-Type, X-StreamVox',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE',
  };
  const voice = { id: 'b71f1361279f4f309d43ca079946aaf3', name: 'Mi voz de muestra', language: 'es', locale: 'es',
    engine: 'personal', installed: true, license: 'Apache-2.0', commercial: 'per-license', origin: 'local' };
  const phrases = ['Bienvenidos a nuestro directo.', 'Julia trajo pan y queso.', 'Ya vamos a empezar.'];
  let saved = false;
  await page.addInitScript(() => {
    const fixture = { permission: false, usbConnected: true, requests: [] as MediaStreamConstraints[], stopped: 0 };
    Object.assign(window, { voiceLabMicrophoneFixture: fixture });
    Object.defineProperty(navigator.mediaDevices, 'enumerateDevices', {
      value: async () => {
        if (!fixture.permission) return [{ kind: 'audioinput', deviceId: '', label: '' }];
        return [
          { kind: 'audioinput', deviceId: 'default', label: 'Default input' },
          { kind: 'audioinput', deviceId: 'internal', label: 'Micrófono interno' },
          ...(fixture.usbConnected ? [{ kind: 'audioinput', deviceId: 'usb', label: 'Micrófono USB' }] : []),
          { kind: 'audiooutput', deviceId: 'speaker', label: 'Altavoces' },
        ];
      },
    });
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async (constraints: MediaStreamConstraints) => {
        fixture.requests.push(constraints);
        fixture.permission = true;
        const context = new AudioContext();
        const source = context.createOscillator();
        const gain = context.createGain();
        const destination = context.createMediaStreamDestination();
        gain.gain.value = .25;
        source.connect(gain).connect(destination);
        source.start();
        const track = destination.stream.getAudioTracks()[0];
        const stop = track.stop.bind(track);
        track.stop = () => { stop(); source.stop(); fixture.stopped++; void context.close(); };
        return destination.stream;
      },
    });
  });
  await page.route(endpoint + '**', async route => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    switch (new URL(request.url()).pathname) {
      case '/v1/voice-lab/status':
        return route.fulfill({ headers, json: { installed: true, stage: 'idle', error: null, phrases: { es: phrases, en: [] } } });
      case '/v1/voice-lab/profiles': {
        const body = request.postDataJSON();
        expect(body).toMatchObject({ name: voice.name, language: 'es', consent: true });
        expect(body.clips).toHaveLength(3);
        expect(body.clips.every((clip: string) => Buffer.from(clip, 'base64').length >= 48_000)).toBe(true);
        saved = true;
        return route.fulfill({ headers, status: 201, json: voice });
      }
      case '/v1/voice-catalog':
        return route.fulfill({ headers, json: saved ? [voice] : [] });
      default:
        return route.fulfill({ headers, status: 404 });
    }
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/#studio/voices');
  await page.getByRole('button', { name: 'Voces aleatorias' }).click();
  await page.getByRole('link', { name: 'Panel de control' }).click();
  await expect(page.getByRole('combobox', { name: 'Voz del chat' })).toHaveValue('shuffle');
  await page.getByRole('link', { name: 'Biblioteca de voces' }).click();
  await expect(page.getByRole('button', { name: 'Voces aleatorias' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Graba tu propia voz' }).click();
  await expect(page.getByRole('heading', { name: 'Graba tu propia voz' })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).include('.voice-lab-grid').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map(violation => violation.id)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const microphone = page.getByRole('combobox', { name: 'Micrófono', exact: true });
  const microphoneFixture = () => page.evaluate(() => (window as unknown as {
    voiceLabMicrophoneFixture: { requests: MediaStreamConstraints[]; stopped: number };
  }).voiceLabMicrophoneFixture);
  expect((await microphoneFixture()).requests).toHaveLength(0);
  await expect(microphone.getByRole('option')).toHaveCount(1);
  await page.getByRole('button', { name: 'Mostrar micrófonos' }).click();
  await expect(microphone.getByRole('option')).toHaveText(['Predeterminado del sistema', 'Micrófono interno', 'Micrófono USB']);
  await expect.poll(async () => (await microphoneFixture()).stopped).toBe(1);
  await microphone.selectOption('usb');
  const setConnected = (connected: boolean) => page.evaluate(value => {
    (window as unknown as { voiceLabMicrophoneFixture: { usbConnected: boolean } }).voiceLabMicrophoneFixture.usbConnected = value;
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
  }, connected);
  await setConnected(false);
  await expect(page.getByText('El micrófono seleccionado no está disponible.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Grabar frase' })).toBeDisabled();
  await setConnected(true);
  await expect(microphone).toHaveValue('usb');
  await expect(page.getByRole('button', { name: 'Grabar frase' })).toBeEnabled();
  const save = page.getByRole('button', { name: 'Guardar mi voz' });
  await expect(save).toBeDisabled();
  for (const [index, phrase] of phrases.entries()) {
    await expect(page.getByText(phrase, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Grabar frase' }).click();
    const stop = page.getByRole('button', { name: 'Detener grabación' });
    await expect(stop).toBeVisible();
    await expect(microphone).toBeDisabled();
    await page.waitForTimeout(1450);
    await stop.click();
    await expect(page.getByText(`${index + 1} de 3 grabadas`)).toBeVisible();
  }
  const { requests } = await microphoneFixture();
  expect(requests).toEqual([
    { audio: true, video: false },
    ...phrases.map(() => ({ audio: { channelCount: 1, deviceId: { exact: 'usb' } }, video: false })),
  ]);
  await page.getByLabel('Nombre de tu voz').fill(voice.name);
  await expect(save).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Estoy grabando mi propia voz.' }).check();
  await save.click();
  await expect(page.getByRole('heading', { name: 'Tu voz está lista' })).toBeVisible();
  await page.getByRole('button', { name: 'Usar voz en el chat' }).click();
  await expect(page.getByRole('button', { name: 'En uso para el chat' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Biblioteca de voces' }).click();
  await expect(page.getByRole('heading', { name: voice.name })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Predeterminada · ES' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Voces aleatorias' })).toHaveAttribute('aria-pressed', 'false');
});
