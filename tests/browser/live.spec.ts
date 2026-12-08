import { expect, test } from '@playwright/test';

const endpoint = 'http://127.0.0.1:4783';
const headers = { 'X-StreamVox': 'local' };
test.use({ trace: 'off', launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } });

test('prepare and cancel Twitch authorization without leaving the local flow', async ({ page, request }) => {
  const online = await request.get(endpoint + '/v1/twitch/status', { headers }).catch(() => null);
  if (!online?.ok()) {
    test.skip(true, 'Local Twitch service is required');
    return;
  }
  test.skip((await online.json()).state !== 'idle', 'An operator already has a Twitch session');
  await page.goto('/#studio/integrations');
  try {
    await page.getByRole('textbox', { name: 'ID de cliente de Twitch' }).fill('x'.repeat(30));
    await page.getByRole('textbox', { name: 'Canal (opcional)' }).fill('example');
    await page.getByRole('button', { name: 'Preparar conexión' }).click();
    const authorize = page.getByRole('link', { name: 'Autorizar en Twitch' });
    await expect(authorize).toBeVisible();
    const url = new URL((await authorize.getAttribute('href'))!);
    expect(url.origin).toBe('https://id.twitch.tv');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('scope')).toBe('user:read:chat');
    expect(url.searchParams.has('client_secret')).toBe(false);
    const forged = await request.get(endpoint + '/v1/twitch/callback?code=invalid&state=invalid');
    expect(forged.status()).toBe(400);
    await page.reload();
    await expect(page.getByRole('link', { name: 'Autorizar en Twitch' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancelar conexión' }).click();
    await expect(page.getByText('Sin conectar', { exact: true })).toBeVisible();
  } finally {
    await request.delete(endpoint + '/v1/twitch/session', { headers });
  }
});

test.describe('OBS browser audio output', () => {

  test('prepares the next OBS message while the first plays and stages it only when its turn starts', async ({ page, context, request }) => {
    test.setTimeout(100_000);
    const service = await request.get(endpoint + '/v1/status', { headers }).catch(() => null);
    test.skip(!service?.ok() || !(await service.json()).installed, 'Install local Kokoro to test prepared OBS playback');
    const obsStatus = await request.get(endpoint + '/v1/obs/status', { headers });
    test.skip(!obsStatus.ok() || (await obsStatus.json()).attached, 'An operator already has an OBS source');
    await page.goto('/#studio/integrations');
    await page.getByRole('button', { name: /URL de fuente/ }).click();
    const privateURL = await page.getByRole('textbox', { name: 'URL privada de fuente de navegador' }).inputValue();
    const source = await context.newPage();
    try {
      await source.goto(privateURL);
      await expect(page.getByText('Fuente conectada')).toBeVisible();
      await page.getByRole('radio', { name: /^OBS/ }).check();
      await page.getByRole('link', { name: 'Panel de control' }).click();
      const first = 'Empieza el directo. Este mensaje es lo bastante largo para comprobar que la fuente mantiene la voz activa mientras se prepara el siguiente mensaje. Vamos a escuchar con calma toda esta frase.';
      const second = 'Segunda locución lista para OBS.';
      for (const text of [first, second]) {
        await page.getByRole('textbox', { name: 'Mensaje de chat' }).fill(text);
        await page.getByRole('button', { name: 'Enviar mensaje' }).click();
      }
      const requests: string[] = [];
      let staged = 0;
      page.on('request', event => {
        const url = new URL(event.url());
        if (url.pathname === '/v1/speech' && event.method() === 'POST') requests.push(event.postDataJSON().text);
        if (url.pathname.startsWith('/v1/obs/stage/') && event.method() === 'POST') staged++;
      });
      const prepared = page.waitForResponse(response => new URL(response.url()).searchParams.get('prefetch') === 'true' &&
        response.request().method() === 'POST', { timeout: 70_000 });
      const upload = page.waitForResponse(response => new URL(response.url()).pathname.startsWith('/v1/obs/stage/') &&
        response.request().method() === 'POST', { timeout: 85_000 });
      await page.getByRole('checkbox', { name: 'Reproducción automática' }).check();
      expect((await prepared).status()).toBe(200);
      await expect(source.locator('#caption')).toHaveText(first);
      await expect(source.locator('#on-air')).toBeVisible();
      expect(staged).toBe(0);
      expect((await upload).status()).toBe(204);
      await expect(source.locator('#caption')).toHaveText(second);
      await expect(source.locator('#on-air')).toBeVisible();
      expect(requests).toEqual([first, second]);
      expect(staged).toBe(1);
      await page.getByRole('link', { name: 'Integraciones' }).click();
      await expect(page.getByText('Intervalo entre mensajes')).toBeVisible();
    } finally {
      await source.close();
    }
  });

  test('sends Kokoro once, reports the real audio peak and remembers independent levels', async ({ page, context, request }) => {
    test.setTimeout(110_000);
    const response = await request.get(endpoint + '/v1/status', { headers }).catch(() => null);
    test.skip(!response?.ok() || !(await response.json()).installed, 'Install local Kokoro to check browser source audio');
    const sourceStatus = await request.get(endpoint + '/v1/obs/status', { headers });
    test.skip(!sourceStatus.ok() || (await sourceStatus.json()).attached, 'An operator already has an OBS source');

    await page.addInitScript(() => {
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        document.documentElement.dataset.localVoice = 'played';
        return start.apply(this, args);
      };
    });
    await page.goto('/#studio/integrations');
    const level = page.getByRole('slider', { name: 'Nivel de salida de voz' });
    const setLevel = async (value: string) => {
      await level.evaluate((element, gain) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter?.call(element, gain);
        element.dispatchEvent(new Event('input', { bubbles: true }));
      }, value);
      await expect(level).toHaveValue(value);
    };
    await setLevel('-16');
    await page.getByRole('button', { name: /URL de fuente/ }).click();
    const privateURL = await page.getByRole('textbox', { name: 'URL privada de fuente de navegador' }).inputValue();
    const source = await context.newPage();
    await source.goto(privateURL);
    await expect(page.getByText('Fuente conectada')).toBeVisible();
    await page.getByRole('radio', { name: /^OBS/ }).check();
    await setLevel('-4');
    await page.getByRole('link', { name: 'Panel de control' }).click();
    await page.getByRole('textbox', { name: 'Mensaje de chat' }).fill('Hola comunidad. Este mensaje se reproduce en una sola salida de StreamVox mientras la fuente muestra el texto de la locución.');
    await page.getByRole('button', { name: 'Enviar mensaje' }).click();
    await page.getByRole('button', { name: 'Reproducir cola' }).click();
    await expect(source.locator('#caption')).toContainText('una sola salida', { timeout: 70_000 });
    await expect(source.locator('#on-air')).toBeVisible();
    const mark = source.locator('#platform-mark');
    await expect(mark).toBeVisible();
    await expect(mark).toHaveAttribute('src', '/obs/platforms/twitch.svg');
    await expect.poll(() => mark.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const chatName = page.getByRole('log').getByText('Invitado');
    const authorColor = await chatName.evaluate(node => getComputedStyle(node).color);
    await expect(source.locator('#speaker')).toHaveCSS('color', authorColor);
    await expect.poll(async () => {
      const live = await request.get(endpoint + '/v1/obs/status', { headers });
      return (await live.json()).feedback?.peak ?? 0;
    }, { timeout: 4000 }).toBeGreaterThan(0);
    expect(await page.locator('html').getAttribute('data-local-voice')).toBeNull();
    await expect(page.getByRole('meter', { name: 'Pico de señal de voz' })).toBeVisible();
    await page.getByRole('link', { name: 'Integraciones' }).click();
    await page.getByRole('button', { name: 'Silenciar audio · Salida OBS' }).click();
    await expect.poll(async () => {
      const live = await request.get(endpoint + '/v1/obs/status', { headers });
      return (await live.json()).feedback?.peak ?? null;
    }, { timeout: 3500 }).toBe(0);
    await expect(page.getByRole('slider', { name: 'Volumen · Salida OBS' })).toHaveValue('-4');
    await expect(page.getByRole('button', { name: 'Silenciar audio · Audio de escritorio' })).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: 'Activar sonido · Salida OBS' }).click();
    await expect.poll(async () => {
      const live = await request.get(endpoint + '/v1/obs/status', { headers });
      return (await live.json()).feedback?.peak ?? 0;
    }, { timeout: 3500 }).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Silencio de emergencia' }).click();
    await expect(source.locator('#on-air')).toBeHidden();
    await expect(page.getByText('Inicio confirmado en OBS', { exact: true })).toBeVisible();
    await page.getByRole('radio', { name: /^Escritorio/ }).check();
    await page.reload();
    await expect(level).toHaveValue('-16');
    await source.close();
  });
});
