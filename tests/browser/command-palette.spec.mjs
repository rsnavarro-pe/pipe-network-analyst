import { expect, test } from '@playwright/test';

test('Command Palette (Ctrl+K) jumps to pipes and analysis modules', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#diagram')).toBeVisible();

  await page.keyboard.press('Control+k');
  await expect(page.locator('#command-palette-dialog')).toBeVisible();

  await page.locator('#command-palette-input').fill('P3');
  await page.keyboard.press('Enter');
  await expect(page.locator('#command-palette-dialog')).toBeHidden();
  await expect(page.locator('#component')).toHaveValue('P3');

  await page.locator('#open-command-palette').click();
  await expect(page.locator('#command-palette-dialog')).toBeVisible();
  await page.locator('#command-palette-input').fill('HGL / EGL Profile');
  await page.keyboard.press('Enter');
  await expect(page.locator('#profile-section')).toBeVisible();
});
