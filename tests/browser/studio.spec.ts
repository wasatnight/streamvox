import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('tall windows show more chat and keep the sidebar wordmark in view', async ({ page }) => {
  await page.setViewportSize({ width: 1074, height: 820 });
  await page.goto('/#studio');
  const message = page.getByRole('textbox', { name: 'Mensaje de chat' });
  const send = page.getByRole('button', { name: 'Enviar mensaje' });
  for (let index = 1; index <= 20; index++) {
    await message.fill('Mensaje de prueba del monitor, número ' + index);
    await send.click();
  }
  const feed = page.getByRole('log');
  const visibleRows = () => feed.evaluate(element => {
    const viewport = element.getBoundingClientRect();
    return [...element.querySelectorAll('li')].filter(row => {
      const bounds = row.getBoundingClientRect();
      return bounds.top >= viewport.top && bounds.bottom <= viewport.bottom;
    }).length;
  });
  await expect(feed.locator('li')).toHaveCount(20);
  await feed.evaluate(element => { element.scrollTop = 0; });
  const short = await visibleRows();
  await page.setViewportSize({ width: 1074, height: 1265 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(visibleRows).toBeGreaterThanOrEqual(short + 2);
  const composer = await message.boundingBox();
  const player = await page.getByRole('region', { name: 'Reproductor' }).boundingBox();
  expect(composer!.y + composer!.height).toBeLessThan(player!.y);
  const markFits = await page.locator('.sidebar .wordmark').evaluate(mark => {
    const sidebar = mark.closest('.sidebar')!.getBoundingClientRect();
    return mark.getBoundingClientRect().right <= sidebar.right;
  });
  expect(markFits).toBe(true);
  await feed.focus();
  await feed.press('End');
  await expect.poll(() => feed.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  const queue = page.getByRole('list', { name: 'Cola de voz' });
  await queue.focus();
  await queue.press('End');
  await expect.poll(() => queue.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
});

test('studio: manual chat, moderation, queue, language and persistence', async ({ page }) => {
  await page.goto('/');
  await page.locator('header').getByRole('link', { name: 'Abrir estudio' }).click();
  await expect(page.getByRole('heading', { name: 'Panel de control' })).toBeVisible();
  const message = page.getByRole('textbox', { name: 'Mensaje de chat' });
  await message.fill('!discord');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  await expect(page.getByText('Comando omitido')).toBeVisible();
  await message.fill('Hola desde el chat');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  await expect(page.getByRole('button', { name: 'Quitar mensaje de Invitado' })).toBeVisible();
  await page.getByRole('link', { name: 'Editar filtros' }).click();
  await page.getByRole('textbox', { name: 'Palabras y expresiones bloqueadas' }).fill('secreto');
  await page.getByRole('button', { name: 'Cambiar a inglés' }).click();
  await expect(page.getByRole('heading', { name: 'Moderation' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Blocked words and phrases' })).toHaveValue('secreto');
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.getByText('Queue is empty')).toBeVisible();
});

test('responsive layout, reduced motion and WCAG automated checks', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/DEL CHAT.*A LA VOZ/);
  await expect(page.getByRole('button', { name: 'Pausar animación' })).toHaveCount(0);
  const check = async () => {
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(violations.map(issue => [issue.id, issue.nodes.map(node => node.target)])).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  };
  await check();
  await page.goto('/#studio');
  await expect(page.getByRole('heading', { name: 'Panel de control' })).toBeVisible();
  await check();
});

test('Piper real audio from queue, pause and skip', async ({ page, request }) => {
  test.setTimeout(85_000);
  const status = await request.get('http://127.0.0.1:4793/v1/status', { headers: { 'X-StreamVox': 'local' } }).catch(() => null);
  test.skip(!status?.ok() || !(await status.json()).installed, 'Piper is optional and must be installed for this test');
  await page.goto('/#studio');
  await expect(page.getByText('Voz disponible')).toBeVisible();
  await page.getByRole('textbox', { name: 'Mensaje de chat' }).fill('Hola, comunidad. Esta frase fue enviada al simulador de StreamVox para verificar el reproductor.');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  const response = page.waitForResponse(res => res.url().endsWith('/v1/speech') && res.request().method() === 'POST');
  await page.getByRole('button', { name: 'Reproducir cola' }).click();
  expect((await response).headers()['content-type']).toBe('audio/wav');
  await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeVisible();
  const meter = page.getByRole('meter', { name: 'Pico de señal de voz' });
  const readPeak = () => meter.evaluate(node => (node as HTMLMeterElement).value);
  await expect.poll(readPeak).toBeGreaterThan(0);
  await page.getByRole('slider', { name: 'Nivel de salida de voz' }).press('Home');
  await expect.poll(readPeak).toBe(0);
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Reanudar', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Saltar', exact: true }).click();
  await expect(page.getByText('En espera', { exact: true })).toBeVisible();
});

test('audio mixer keeps independent gains and mute states at narrow widths', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#studio/integrations');
  const mixer = page.getByRole('region', { name: 'Mezclador de audio' });
  const desktop = mixer.getByRole('slider', { name: 'Volumen · Audio de escritorio' });
  const obs = mixer.getByRole('slider', { name: 'Volumen · Salida OBS' });
  await desktop.press('Home');
  await desktop.press('ArrowRight');
  await obs.press('End');
  await mixer.getByRole('button', { name: 'Silenciar audio · Audio de escritorio' }).press('Space');
  await expect(mixer.getByRole('button', { name: 'Activar sonido · Audio de escritorio' })).toHaveAttribute('aria-pressed', 'true');
  await expect(mixer.getByRole('button', { name: 'Silenciar audio · Salida OBS' })).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(desktop).toHaveValue('-41.5');
  await expect(obs).toHaveValue('12');
  await expect(mixer.getByRole('button', { name: 'Activar sonido · Audio de escritorio' })).toHaveAttribute('aria-pressed', 'true');
  await expect(mixer.getByRole('meter', { name: 'Pico de señal de voz · Audio de escritorio' })).toHaveAttribute('value', '0');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('voice selection stays separate from audible sample preparation', async ({ page }) => {
  const server = 'http://127.0.0.1:4793/v1';
  const accessHeaders = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:5183',
    'Access-Control-Allow-Headers': 'Content-Type, X-StreamVox',
  };
  await page.route(server + '/**', route => {
    const url = route.request().url();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: accessHeaders });
    if (url === server + '/status') return route.fulfill({
      headers: accessHeaders, json: { installed: true, downloading: false, received: 0, total: 1, error: null },
    });
    if (new URL(url).pathname === '/v1/voice-catalog') return route.fulfill({
      headers: accessHeaders, json: [
        { id: 'ef_dora', name: 'Dora', engine: 'piper', language: 'es', locale: 'es', installed: true, origin: '' },
        { id: 'em_alex', name: 'Alex', engine: 'piper', language: 'es', locale: 'es', installed: true, origin: '' },
        { id: 'em_santa', name: 'Santa', engine: 'piper', language: 'es', locale: 'es', installed: true, origin: '' },
        { id: 'af_bella', name: 'Bella', engine: 'piper', language: 'en', locale: 'en', installed: true, origin: '' },
      ],
    });
    return route.fulfill({ status: 503, headers: accessHeaders });
  });
  let release = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(server + '/speech', async route => {
    await pending;
    await route.abort().catch(() => {});
  });
  await page.setViewportSize({ width: 390, height: 844 });
  try {
    await page.goto('/#studio/voices');
    const dora = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Dora', exact: true }) });
    const bella = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Bella', exact: true }) });
    await bella.getByRole('button', { name: 'Usar voz' }).click();
    await expect(bella.getByRole('button', { name: 'Predeterminada · EN' })).toBeVisible();
    await expect(dora.getByRole('button', { name: 'Usar voz' })).toBeVisible();
    await expect(page.getByText('Preparando muestra…', { exact: true })).toHaveCount(0);
    const listen = dora.getByRole('button', { name: 'Escuchar Dora' });
    await expect(listen).toHaveText('Escuchar');
    await listen.click();
    await expect(dora.getByRole('status')).toHaveText('Preparando muestra…');
    await expect(bella.getByRole('button', { name: 'Escuchar Bella' })).toBeDisabled();
    await dora.getByRole('button', { name: 'Detener muestra · Dora' }).click();
    await expect(dora.getByRole('status')).toHaveCount(0);
    await expect(listen).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  } finally {
    release();
  }
});

test('Piper takes the chosen voice from the library to the chat queue', async ({ page, request }) => {
  const server = 'http://127.0.0.1:4793/v1';
  const headers = { 'X-StreamVox': 'local' };
  const status = await request.get(server + '/status', { headers }).catch(() => null);
  test.skip(!status?.ok() || !(await status.json()).piperAvailable, 'Piper is optional');
  const catalog = await (await request.get(server + '/voice-catalog', { headers })).json();
  test.skip(!catalog.some((voice: { id: string; installed: boolean }) => voice.id === 'es_MX-ald-medium' && voice.installed),
    'The Ald model is optional');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#studio/voices');
  await page.getByRole('combobox', { name: 'Filtrar motor' }).selectOption('piper');
  await page.getByRole('textbox', { name: 'Buscar una voz' }).fill('es-MX');
  const ald = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Ald', exact: true }) });
  const listen = ald.getByRole('button', { name: 'Escuchar Ald' });
  await expect(listen).toBeEnabled();
  const preview = page.waitForResponse(res => res.url() === server + '/speech' && res.request().method() === 'POST');
  await listen.click();
  expect((await preview).headers()['content-type']).toBe('audio/wav');
  await expect(ald.getByRole('status')).toHaveText('Reproduciendo muestra');
  await ald.getByRole('button', { name: 'Detener muestra · Ald' }).click();
  await ald.getByRole('button', { name: 'Usar voz' }).click();
  await expect(ald.getByRole('button', { name: 'Predeterminada · ES' })).toBeVisible();

  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map(issue => [issue.id, issue.nodes.map(node => node.target)])).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await page.getByRole('link', { name: 'Panel de control' }).click();
  await page.getByRole('checkbox', { name: 'Reproducción automática' }).check();
  await page.getByRole('textbox', { name: 'Mensaje de chat' }).fill('Hola, gracias por estar aquí.');
  const chat = page.waitForResponse(res => res.url() === server + '/speech' && res.request().method() === 'POST');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  const response = await chat;
  expect(response.request().postDataJSON()).toMatchObject({ engine: 'piper', voice: 'es_MX-ald-medium', sample: false });
  expect(response.headers()['content-type']).toBe('audio/wav');
});
