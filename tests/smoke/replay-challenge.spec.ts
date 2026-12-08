import { expect, test } from '@playwright/test';
import { mockReadOnlyLeaderboard } from './url';

const REPLAY_ID = '32061cbf-b3ea-45cb-affe-c44e30ac77ef';

test('watch runs on current LCD, offers 4x and exits without changing menu', async ({ page }) => {
  await page.route('**/api/leaderboards/top?**', route => {
    const category = new URL(route.request().url()).searchParams.get('category');
    return route.fulfill({ json: { category, entries: [{ rank: 1, nickname: 'Player', score: 5, toyId: 'clock99', replayId: REPLAY_ID }] } });
  });
  await page.route('**/api/leaderboards/replay?**', route => route.fulfill({ json: {
    replay: { version: 1, selection: { gameId: 'racing', toyId: 'clock99', mode: 0, rulesetVersion: '1', startProfile: 'standard-v1' },
      seed: 1, level: 0, speed: 0, frames: [[0, 0, 0, 2803]] },
  } }));
  await page.goto('./?toy=clock99&game=2');
  await page.locator('#corner-lang').click();
  await expect(page.getByText('Personal Best', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Watch replay' }).click();
  await expect(page.getByText('Watching replay')).toBeVisible();
  await page.getByLabel('Playback speed').selectOption('4');
  await page.keyboard.press('Escape');
  await expect(page.getByText('Watching replay')).toBeHidden();
  await expect(page.locator('#game-area')).toHaveAttribute('data-game', 'racing');
  await expect(page.locator('#game-area')).toHaveAttribute('data-power', 'off');
});

test('a Pages challenge link copies the selected mode and keeps the base path', async ({ page, context }) => {
  await mockReadOnlyLeaderboard(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./?toy=brickgame&game=1&variant=3&level=2&speed=4');
  await expect(page.locator('#game-area')).toHaveAttribute('data-mode', '3');
  await expect(page.locator('#game-area')).toHaveAttribute('data-level', '2');
  await expect(page.locator('#game-area')).toHaveAttribute('data-speed', '4');
  await page.getByRole('button', { name: 'Скопировать ссылку на этот режим' }).click();
  await expect(page.getByText('Ссылка скопирована', { exact: true })).toBeAttached();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  const url = new URL(copied);
  expect(url.pathname).toBe('/CrocodileMario/');
  expect(Object.fromEntries(url.searchParams)).toMatchObject({ toy: 'brickgame', game: '1', variant: '3', level: '2', speed: '4' });
  await page.goto(copied);
  await expect(page.locator('#game-area')).toHaveAttribute('data-mode', '3');
  const manifest = await page.request.get('./manifest.webmanifest');
  expect(await manifest.json()).toMatchObject({ display: 'fullscreen', scope: './' });
});

test('shell and reconstruction models show the reference checklist', async ({ page }) => {
  await mockReadOnlyLeaderboard(page);
  for (const toy of ['taksun', 'alibaba', 'fm38', 'prince118', 'clock99']) {
    await page.goto(`./?toy=${toy}`);
    const card = page.getByRole('region', { name: 'Материалы для реконструкции' });
    await expect(card.locator('dd')).toHaveCount(5);
    await card.getByText('У меня есть оригинал').click();
    await expect(card.getByRole('link', { name: 'Приложить материалы на GitHub' })).toBeVisible();
  }
});

test('touch vibration and presentation settings apply and persist', async ({ page }) => {
  await mockReadOnlyLeaderboard(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 1 });
    Object.defineProperty(navigator, 'vibrate', { value: (ms: number) => {
      document.documentElement.dataset['vibration'] = String(ms);
      return true;
    } });
  });
  await page.goto('./?toy=brickgame&view=full');
  await page.locator('#base [data-key="onoff"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-vibration', '12');
  await page.locator('#corner-settings').click();
  await expect(page.locator('#settings-haptics')).toBeChecked();
  await page.locator('#settings-sound-profile').selectOption('piezo');
  await page.getByRole('dialog').getByRole('button', { name: 'Закрыть' }).click();
  await page.locator('#lcd-decay').check();
  const display = await page.evaluate(() => JSON.parse(localStorage.getItem('crocodile-mario:settings:v1') ?? '{}').display);
  expect(display).toMatchObject({ lcdDecay: true, soundProfile: 'piezo' });
  await page.reload();
  await expect(page.locator('#lcd-decay')).toBeChecked();
});
