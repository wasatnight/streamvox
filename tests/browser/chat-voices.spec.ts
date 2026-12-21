import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

function shortWave() {
  const samples = 2400;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24000, 24);
  wav.writeUInt32LE(48000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  return wav;
}

test('shows stable author colors and platform marks, then rotates through the queued voices', async ({ page }) => {
  const chosen: string[] = [];
  const spoken: string[] = [];
  const headers = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:5183',
    'Access-Control-Allow-Headers': 'Content-Type, X-StreamVox',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE',
  };
  await page.addInitScript(() => {
    if (window.speechSynthesis) Object.defineProperty(window.speechSynthesis, 'getVoices', { value: () => [] });
  });
  await page.route('http://127.0.0.1:4793/v1/**', route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (pathname === '/v1/status') return route.fulfill({
      headers, json: { installed: true, downloading: false, received: 0, total: 1, error: null },
    });
    if (pathname === '/v1/voice-catalog') return route.fulfill({
      headers: headers, json: [
        { id: 'ef_dora', name: 'Dora', engine: 'piper', language: 'es', locale: 'es', installed: true, origin: '' },
        { id: 'em_alex', name: 'Alex', engine: 'piper', language: 'es', locale: 'es', installed: true, origin: '' },
        { id: 'em_santa', name: 'Santa', engine: 'piper', language: 'es', locale: 'es', installed: true, origin: '' },
        { id: 'af_bella', name: 'Bella', engine: 'piper', language: 'en', locale: 'en', installed: true, origin: '' },
      ],
    });
    if (pathname === '/v1/speech') {
      chosen.push(request.postDataJSON().voice);
      spoken.push(request.postDataJSON().text);
      return route.fulfill({ headers, body: shortWave(), contentType: 'audio/wav' });
    }
    return route.fulfill({ status: 404, headers });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#studio');
  await expect(page.getByText('Voz disponible')).toBeAttached();
  const mode = page.getByRole('combobox', { name: 'Voz del chat' });
  const announce = page.getByRole('checkbox', { name: 'Leer nombre del usuario' });
  await expect(mode).toHaveValue('fixed');
  await expect(announce).not.toBeChecked();
  await mode.selectOption('shuffle');
  await page.getByText('Plataforma, usuario e idioma', { exact: true }).click();
  const publish = async (user: string, site: string, text: string) => {
    await page.getByRole('textbox', { name: 'Usuario', exact: true }).fill(user);
    await page.getByRole('combobox', { name: 'Fuente simulada' }).selectOption(site);
    await page.getByRole('textbox', { name: 'Mensaje de chat' }).fill(text);
    await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  };
  await publish('Luna', 'twitch', 'Saludos al estudio.');
  await publish('Mar', 'kick', 'Llegó la segunda voz.');
  await publish('Luna', 'twitch', 'Seguimos probando el chat.');
  await publish('Mar', 'kick', 'La cola empieza otro ciclo.');
  const feed = page.getByRole('log');
  const colorOf = (name: string) => feed.getByText(name, { exact: true }).evaluateAll(nodes => nodes.map(node => getComputedStyle(node).color));
  const luna = await colorOf('Luna');
  const mar = await colorOf('Mar');
  expect(luna).toEqual([luna[0], luna[0]]);
  expect(mar).toEqual([mar[0], mar[0]]);
  expect(luna[0]).not.toBe(mar[0]);
  const backgrounds = await feed.locator('.chat-message').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).backgroundColor));
  expect(backgrounds[0]).toBe(backgrounds[2]);
  expect(backgrounds[1]).toBe(backgrounds[3]);
  expect(backgrounds[0]).not.toBe(backgrounds[1]);
  expect(backgrounds.every(color => color !== 'rgba(0, 0, 0, 0)')).toBe(true);
  for (const platform of ['twitch', 'kick']) {
    const marks = feed.locator('img[data-platform="' + platform + '"]');
    await expect(marks).toHaveCount(2);
    await expect.poll(() => marks.first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  const { violations } = await new AxeBuilder({ page }).include('.dashboard-grid').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map(issue => issue.id)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await announce.check();
  await page.getByRole('checkbox', { name: 'Reproducción automática' }).check();
  await expect.poll(() => chosen.length).toBe(4);
  expect(new Set(chosen.slice(0, 3))).toEqual(new Set(['ef_dora', 'em_alex', 'em_santa']));
  expect(chosen[3]).not.toBe(chosen[2]);
  expect(spoken).toEqual(['Luna. Saludos al estudio.', 'Mar. Llegó la segunda voz.', 'Luna. Seguimos probando el chat.', 'Mar. La cola empieza otro ciclo.']);
  await expect(page.getByText('0 / 20 en espera')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Reproductor' }).getByText('En espera', { exact: true })).toBeVisible();
  await announce.uncheck();
  await publish('Luna', 'twitch', 'Ahora se lee solo el comentario.');
  await expect.poll(() => spoken.length).toBe(5);
  expect(spoken[4]).toBe('Ahora se lee solo el comentario.');
  await announce.check();

  await page.reload();
  await expect(mode).toHaveValue('shuffle');
  await expect(announce).toBeChecked();
  await mode.selectOption('fixed');
  await page.reload();
  await expect(mode).toHaveValue('fixed');
  await page.getByRole('button', { name: 'Chat concurrido' }).click();
  await expect.poll(() => feed.locator('.chat-author strong').count()).toBeGreaterThan(4);
  await page.getByRole('button', { name: 'Detener' }).click();
  await expect(page.getByRole('button', { name: 'Chat concurrido' })).toBeVisible();
});
