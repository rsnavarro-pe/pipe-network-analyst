import { expect, test } from '@playwright/test';

async function waitForSolved(page) {
  await expect(page.locator('#status-chip')).not.toHaveText(/Loading|Solving/);
  await expect(page.locator('#status-chip')).toHaveText(/Solved|warning|Warning|out of range/i);
  await expect(page.locator('#solve')).toBeEnabled();
}

test.describe('Canvas Draw-to-Scale mode', () => {
  test('Enabling Draw to Scale shows live scale bar, responds to grid step and units, and scales new pipes', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await waitForSolved(page);

    const scaleBar = page.locator('#map-scale-bar');
    await expect(scaleBar).toBeHidden();

    // Enable Draw to Scale in Layout menu.
    const layoutMenu = page.locator('#layout-tools');
    await layoutMenu.locator('summary').click();
    await page.locator('#draw-to-scale').click();
    await expect(scaleBar).toBeVisible();
    await expect(scaleBar).toContainText('ft');

    // Update grid step to 25 ft and verify scale bar updates.
    if (!(await layoutMenu.evaluate((el) => el.open))) await layoutMenu.locator('summary').click();
    await page.locator('#grid-step-input').fill('25');
    await page.locator('#grid-step-input').dispatchEvent('change');
    await expect(scaleBar).toContainText(/25\.0 ft|50\.0 ft|75\.0 ft/);
    if (await layoutMenu.evaluate((el) => el.open)) await layoutMenu.locator('summary').click();

    // Switch to Metric and verify scale bar switches to meters.
    await page.locator('#unit-system').selectOption('si');
    await expect(scaleBar).toContainText(' m ');

    // Connect a new pipe between N1 and N3 (not directly connected) -> length derived from grid distance, not 30.48 m.
    await page.locator('button[data-tool="pipe"]').click();
    await page.locator('#map-labels button[data-element="N1"]').click({ force: true });
    await page.locator('#map-labels button[data-element="N3"]').click({ force: true });
    const newLength = Number(await page.locator('#input-lengthM').inputValue());
    expect(newLength).toBeGreaterThan(50);
    expect(Math.abs(newLength - 30.48)).toBeGreaterThan(10);

    expect(errors).toEqual([]);
  });
});
