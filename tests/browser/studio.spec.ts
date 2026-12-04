import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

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

test('Kokoro real audio from queue, pause and skip', async ({ page, request }) => {
  test.setTimeout(85_000);
  const status = await request.get('http://127.0.0.1:4783/v1/status', { headers: { 'X-StreamVox': 'local' } }).catch(() => null);
  test.skip(!status?.ok() || !(await status.json()).installed, 'Kokoro is optional and must be installed for this test');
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
