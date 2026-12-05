import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('Twitch, Kick and opt-in TikTok LIVE share the queue with independent connections', async ({ page }, testInfo) => {
  const endpoint = 'http://127.0.0.1:4783/v1/';
  const headers = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
    'Access-Control-Allow-Headers': 'Content-Type, X-StreamVox',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE',
  };
  let kickConnected = false;
  let tikTokConnected = false;
  let tikTokCalls = 0;
  let kickLanguage = 'es';
  let sentTwitch = false;
  let sentKick = false;
  let sentTikTok = false;
  const message = (source: 'kick' | 'twitch' | 'tiktok', channel: string, user: string, text: string, language: string) => ({
    id: source + ':fixture', source, platform: source, channel, user, roles: ['viewer'],
    text, language, date: Date.now(), metadata: { event: 'chat' },
  });
  const status = (events: unknown[] = []) => ({
    configured: true, state: kickConnected ? 'connected' : 'idle', error: null,
    channel: kickConnected ? 'kick-canal' : '', cursor: Number(sentKick), epoch: 'fixture', events,
  });
  const tikTokStatus = (events: unknown[] = []) => ({
    state: tikTokConnected ? 'connected' : 'idle', error: null, cursor: Number(sentTikTok), epoch: 'fixture', events,
  });

  await page.route(endpoint + '**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (path === '/v1/kick/session' && method === 'POST') {
      kickLanguage = request.postDataJSON().language;
      kickConnected = true;
      return route.fulfill({ headers, json: status() });
    }
    if (path === '/v1/kick/session' && method === 'DELETE') {
      kickConnected = false;
      return route.fulfill({ status: 204, headers });
    }
    if (path === '/v1/kick/status') {
      const deliver = kickConnected && !sentKick;
      sentKick ||= deliver;
      return route.fulfill({ headers, json: status(deliver ?
        [message('kick', 'kick-canal', 'Bruno', 'Mensaje simultáneo de Kick', kickLanguage)] : []) });
    }
    if (path === '/v1/tiktok/session' && method === 'POST') {
      expect(request.postDataJSON()).toEqual({ experimental: true, language: 'es' });
      tikTokConnected = true;
      return route.fulfill({ headers, json: tikTokStatus() });
    }
    if (path === '/v1/tiktok/session' && method === 'DELETE') {
      tikTokConnected = false;
      return route.fulfill({ status: 204, headers });
    }
    if (path === '/v1/tiktok/status') {
      tikTokCalls++;
      const deliver = tikTokConnected && !sentTikTok;
      sentTikTok ||= deliver;
      return route.fulfill({ headers, json: tikTokStatus(deliver ?
        [message('tiktok', 'tikfinity', 'Luz', 'Saludos desde el directo de TikTok', 'es')] : []) });
    }
    if (path === '/v1/twitch/status') {
      const deliver = kickConnected && !sentTwitch;
      sentTwitch ||= deliver;
      return route.fulfill({ headers, json: {
        state: 'connected', account: 'twitch-canal', channel: 'twitch-canal', error: null, epoch: 'fixture',
        authorizationUrl: null, cursor: Number(sentTwitch),
        events: deliver ? [message('twitch', 'twitch-canal', 'Andrea', 'Saludos desde Twitch', 'es')] : [],
      } });
    }
    if (path === '/v1/obs/status') return route.fulfill({ headers, json: { enabled: false, attached: false } });
    return route.fulfill({ status: 404, headers });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#studio/integrations');
  const panel = page.getByRole('region', { name: 'Kick', exact: true });
  const tikTok = page.getByRole('region', { name: 'TikTok LIVE', exact: true });
  const experimental = tikTok.getByRole('checkbox', { name: 'Habilitar TikTok LIVE experimental' });
  await expect(experimental).not.toBeChecked();
  await expect(tikTok.getByRole('button', { name: 'Conectar a TikFinity' })).toHaveCount(0);
  await panel.getByRole('combobox', { name: 'Idioma de Kick' }).selectOption('en');
  await panel.getByRole('button', { name: 'Conectar Kick', exact: true }).click();
  await expect(panel.getByRole('status')).toHaveText('Conectado');
  expect(tikTokCalls).toBe(0);
  await experimental.check();
  await tikTok.getByRole('button', { name: 'Conectar a TikFinity' }).click();
  await expect(tikTok.getByRole('status')).toHaveText('Conectado a TikFinity');
  await expect(panel.getByRole('combobox', { name: 'Idioma de Kick' })).toBeDisabled();
  const { violations } = await new AxeBuilder({ page }).include('section[aria-labelledby="kick-title"]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await testInfo.attach('Kick mobile', { body: await panel.screenshot(), contentType: 'image/png' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await testInfo.attach('Kick desktop', { body: await panel.screenshot(), contentType: 'image/png' });

  await page.getByRole('link', { name: 'Panel de control' }).click();
  await expect(page.getByText('Kick · #kick-canal')).toBeVisible();
  await expect(page.getByText('Twitch · #twitch-canal')).toBeVisible();
  await expect(page.getByText('TikTok LIVE · TikFinity')).toBeVisible();
  await expect(page.getByRole('log').getByText('Mensaje simultáneo de Kick')).toBeVisible();
  await expect(page.getByRole('log').getByText('Saludos desde Twitch')).toBeVisible();
  await expect(page.getByRole('log').getByText('Saludos desde el directo de TikTok')).toBeVisible();
  const tikTokMark = page.getByRole('log').locator('img[data-platform="tiktok"]');
  await expect(tikTokMark).toBeVisible();
  await expect.poll(() => tikTokMark.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole('img', { name: 'TikTok LIVE', exact: true })).toBeVisible();
  await expect(page.getByRole('log').getByText('Kick · EN')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quitar mensaje de Bruno' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quitar mensaje de Andrea' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quitar mensaje de Luz' })).toBeVisible();

  await page.getByRole('link', { name: 'Integraciones' }).click();
  await tikTok.getByRole('button', { name: 'Desconectar TikTok LIVE' }).click();
  await expect(tikTok.getByRole('status')).toHaveText('Sin conectar');
  await experimental.uncheck();
  await expect(tikTok.getByRole('status')).toHaveText('Modo experimental desactivado');
  await expect(panel.getByRole('status')).toHaveText('Conectado');
  await panel.getByRole('button', { name: 'Desconectar Kick' }).click();
  await expect(panel.getByRole('status')).toHaveText('Sin conectar');
  await expect(page.getByRole('region', { name: 'Twitch', exact: true }).getByRole('status')).toHaveText('Conectado');
});
