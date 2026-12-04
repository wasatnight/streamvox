import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('Kick and Twitch feed the same queue with independent connections', async ({ page }, testInfo) => {
  const endpoint = 'http://127.0.0.1:4783/v1/';
  const headers = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
    'Access-Control-Allow-Headers': 'Content-Type, X-StreamVox',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE',
  };
  let kickConnected = false;
  let kickLanguage = 'es';
  let sentTwitch = false;
  let sentKick = false;
  const message = (source: 'kick' | 'twitch', channel: string, user: string, text: string, language: string) => ({
    id: source + ':fixture', source, platform: source, channel, user, roles: ['viewer'],
    text, language, date: Date.now(), metadata: { event: 'chat' },
  });
  const status = (events: unknown[] = []) => ({
    configured: true, state: kickConnected ? 'connected' : 'idle', error: null,
    channel: kickConnected ? 'kick-canal' : '', cursor: Number(sentKick), epoch: 'fixture', events,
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
  await panel.getByRole('combobox', { name: 'Idioma de Kick' }).selectOption('en');
  await panel.getByRole('button', { name: 'Conectar Kick', exact: true }).click();
  await expect(panel.getByRole('status')).toHaveText('Conectado');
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
  await expect(page.getByRole('log').getByText('Mensaje simultáneo de Kick')).toBeVisible();
  await expect(page.getByRole('log').getByText('Saludos desde Twitch')).toBeVisible();
  await expect(page.getByRole('log').getByText('Kick · EN')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quitar mensaje de Bruno' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quitar mensaje de Andrea' })).toBeVisible();

  await page.getByRole('link', { name: 'Integraciones' }).click();
  await panel.getByRole('button', { name: 'Desconectar Kick' }).click();
  await expect(panel.getByRole('status')).toHaveText('Sin conectar');
  await expect(page.getByRole('region', { name: 'Twitch', exact: true }).getByRole('status')).toHaveText('Conectado');
});
