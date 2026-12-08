import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { defaultRules } from '../../packages/core/moderation';

test('prepares a saved stream profile and checks voice and alerts through OBS', async ({ page }) => {
  const voice = {
    id: 'b71f1361279f4f309d43ca079946aaf3', name: 'Mi voz de muestra', language: 'es', locale: 'es',
    engine: 'personal', installed: true, license: 'Apache-2.0', commercial: 'per-license', origin: 'local',
  };
  const profile = {
    name: 'Mi directo', rules: defaultRules, voiceIds: { es: 'personal/' + voice.id, en: '' }, routes: [],
    speed: 1, volume: .25, obsVolume: .6, desktopMuted: true, obsMuted: false,
  };
  const requests: string[] = [];
  let warmed = false;
  const lab = () => ({
    installed: true, stage: 'idle', error: null, device: 'cuda-graphs', warm: warmed, preparedVoices: warmed ? [voice.id] : [],
  });
  const headers = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
    'Access-Control-Allow-Headers': 'Content-Type, X-StreamVox',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE',
  };
  await page.route('http://127.0.0.1:4783/v1/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    switch (path) {
      case '/v1/status': return route.fulfill({ headers, json: { installed: true } });
      case '/v1/voice-catalog': return route.fulfill({ headers, json: [voice] });
      case '/v1/voice-lab/status': return route.fulfill({ headers, json: lab() });
      case '/v1/voice-lab/warm':
        expect(request.postDataJSON()).toEqual({ voice: voice.id });
        warmed = true;
        return route.fulfill({ headers, json: lab() });
      case '/v1/obs/status': return route.fulfill({ headers, json: { enabled: true, attached: true, feedback: null } });
      case '/v1/speech':
        expect(request.postDataJSON()).toMatchObject({ voice: voice.id });
        requests.push('voice');
        return route.fulfill({ headers, status: 204 });
      case '/v1/obs/playback':
        if (request.postDataJSON().state === 'playing') {
          expect(request.postDataJSON()).toMatchObject({ route: 'obs', gain: .6 });
          requests.push('playback');
        }
        return route.fulfill({ headers, json: { enabled: true, attached: true, feedback: { state: 'ended', peak: 0, wave: [] } } });
      case '/v1/obs/alert-test/follow':
      case '/v1/obs/alert-test/gift':
        requests.push(path.split('/').pop()!);
        return route.fulfill({ headers, status: 204 });
      default: return route.fulfill({ headers, status: 404 });
    }
  });
  await page.addInitScript(value => {
    if (!localStorage.getItem('streamvox-prefs-v1')) {
      localStorage.setItem('streamvox-prefs-v1', JSON.stringify({ version: 1, state: { profiles: [value] } }));
    }
  }, profile);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#studio/live');
  await expect(page.getByRole('heading', { name: 'Modo Directo' })).toBeVisible();
  await expect(page.getByText('Fuente conectada', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Perfil del directo' }).selectOption('Mi directo');
  await page.getByRole('button', { name: 'Preparar directo' }).click();
  await expect(page.getByText('NVIDIA CUDA rápido · Voz preparada')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Probar voz' })).toBeDisabled();
  await page.getByRole('combobox', { name: 'Salida de la voz' }).selectOption('obs');
  await page.getByRole('button', { name: 'Probar voz' }).click();
  await expect.poll(() => requests).toEqual(['voice', 'playback']);
  await page.getByRole('button', { name: 'Probar seguidor' }).click();
  await expect(page.getByText('Prueba de seguidor enviada a OBS.')).toBeVisible();
  await page.getByRole('button', { name: 'Probar regalo' }).click();
  await expect(page.getByText('Prueba de regalo enviada a OBS.')).toBeVisible();
  expect(requests).toEqual(['voice', 'playback', 'follow', 'gift']);
  const { violations } = await new AxeBuilder({ page }).include('.ready-layout').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map(issue => issue.id)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
