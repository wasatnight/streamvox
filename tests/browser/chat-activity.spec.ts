import { expect, test } from '@playwright/test';

test('clear tests stops the simulator and preserves real chat, queue and TikTok activity', async ({ page }) => {
  const headers = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
    'Access-Control-Allow-Headers': 'Content-Type, X-StreamVox',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE',
  };
  await page.addInitScript(() => {
    localStorage.setItem('streamvox-prefs-v1', JSON.stringify({
      version: 1, state: { tiktokExperimental: true },
    }));
  });
  const event = (id: string, kind: string, user: string, text: string) => ({
    id, source: 'tiktok', platform: 'tiktok', channel: 'qa-room', user, text,
    roles: ['viewer'], language: 'es', date: Date.now(), metadata: { event: kind },
  });
  await page.route('http://127.0.0.1:4783/v1/**', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    if (url.pathname === '/v1/tiktok/status') {
      return route.fulfill({ headers, json: {
        state: 'connected', error: null, epoch: 'qa', cursor: 3,
        events: url.searchParams.has('after') ? [] : [
          event('ch1', 'chat', 'DirectoReal', 'Mensaje auténtico'),
          event('fw1', 'follow', 'SeguidorQA', 'Empezó a seguirte.'),
          { ...event('g1', 'gift', 'RegaloQA', 'Envió Rosa ×3.'), metadata: { event: 'gift', gift: 'Rosa', count: 3 } },
        ],
      } });
    }
    return route.fulfill({ headers, status: 404 });
  });
  await page.goto('/#studio');
  const feed = page.getByRole('log');
  const rows = feed.locator('li');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('Mensaje auténtico');
  await expect(rows.nth(1)).toContainText('Nuevo seguidor');
  await expect(rows.nth(2)).toContainText('RegaloQA');
  await expect(feed.locator('.chat-event--follow')).toContainText('Nuevo seguidor');
  await expect(feed.locator('.chat-event--gift')).toContainText('Regalo recibido');
  await expect(feed.locator('.chat-event--gift .chat-event-count')).toHaveText('×3');
  await expect(feed.locator('.chat-event .chat-message, .chat-event .decision')).toHaveCount(0);
  await expect(feed.locator('.chat-message')).toHaveCount(1);
  const queue = page.getByRole('list', { name: 'Cola de voz' });
  await expect(queue.locator('li')).toHaveCount(1);
  const compose = page.getByRole('textbox', { name: 'Mensaje de chat' });
  await compose.fill('Prueba manual de limpieza');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  await expect(rows.last()).toContainText('Prueba manual de limpieza');
  await page.getByRole('button', { name: 'Chat concurrido' }).click();
  await expect(rows.last()).toContainText('Simulador');
  await page.getByRole('button', { name: 'Limpiar pruebas' }).click();
  await expect(page.getByRole('button', { name: 'Generar chat' })).toBeVisible();
  await expect(rows).toHaveCount(3);
  await expect(feed).not.toContainText('Simulador');
  await expect(queue.locator('li')).toHaveCount(1);
  await expect(queue).toContainText('DirectoReal');
  await compose.fill('Prueba manual de limpieza');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  await expect(queue.locator('li')).toHaveCount(2);
});

test('new chat rows are placed last and follow the bottom only when already there', async ({ page }) => {
  await page.goto('/#studio');
  const compose = page.getByRole('textbox', { name: 'Mensaje de chat' });
  const send = page.getByRole('button', { name: 'Enviar mensaje' });
  const feed = page.getByRole('log');
  for (let i = 1; i <= 20; i++) {
    await compose.fill('Prueba de orden ' + i);
    await send.click();
  }
  await expect(feed.locator('li').first()).toHaveText(/Prueba de orden 1$/);
  await expect(feed.locator('li').last()).toContainText('Prueba de orden 20');
  const fromBottom = () => feed.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop);
  await expect.poll(fromBottom).toBeLessThanOrEqual(4);
  await feed.focus();
  await feed.press('Home');
  await expect.poll(() => feed.evaluate(el => el.scrollTop)).toBe(0);
  await compose.fill('Nuevo mensaje abajo');
  await send.click();
  await expect(feed.locator('li').last()).toContainText('Nuevo mensaje abajo');
  await expect.poll(() => feed.evaluate(el => el.scrollTop)).toBe(0);
  await feed.focus();
  await feed.press('End');
  await expect.poll(fromBottom).toBeLessThanOrEqual(4);
  await compose.fill('Sigue el directo');
  await send.click();
  await expect(feed.locator('li').last()).toContainText('Sigue el directo');
  await expect.poll(fromBottom).toBeLessThanOrEqual(4);
});
