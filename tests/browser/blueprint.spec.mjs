import { expect, test } from '@playwright/test';

const tinySvg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#cce"/></svg>';

test('Blueprint overlay loads behind schematic, adjusts opacity/scale, and clears', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#diagram')).toBeVisible();

  await page.locator('#blueprint-tools > summary').click();
  await expect(page.locator('#blueprint-status')).toHaveText('No image loaded');
  await expect(page.locator('#blueprint-opacity')).toBeDisabled();

  await page.locator('#blueprint-file').setInputFiles({
    name: 'site-plan.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(tinySvg),
  });

  const img = page.locator('#diagram image.blueprint-image');
  await expect(img).toBeVisible();
  await expect(img).toHaveAttribute('opacity', '0.45');
  await expect(page.locator('#blueprint-status')).toHaveText('site-plan.svg');
  await expect(page.locator('#blueprint-opacity')).toBeEnabled();

  const initialWidth = Number(await img.getAttribute('width'));
  await page.locator('#blueprint-opacity').fill('75');
  await page.locator('#blueprint-opacity').dispatchEvent('input');
  await expect(img).toHaveAttribute('opacity', '0.75');
  await expect(page.locator('#blueprint-opacity-val')).toHaveText('75%');

  await page.locator('#blueprint-scale').fill('150');
  await page.locator('#blueprint-scale').dispatchEvent('input');
  const scaledWidth = Number(await img.getAttribute('width'));
  expect(scaledWidth).toBeGreaterThan(initialWidth * 1.3);

  await page.locator('#blueprint-clear').click();
  await expect(img).toHaveCount(0);
  await expect(page.locator('#blueprint-status')).toHaveText('No image loaded');
});
