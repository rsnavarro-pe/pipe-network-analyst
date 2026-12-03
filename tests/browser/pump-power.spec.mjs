import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function waitForSolved(page) {
  await expect(page.locator('#status-chip')).not.toHaveText(/Loading|Solving/);
  await expect(page.locator('#status-chip')).toHaveText(/Solved|warning|Warning|out of range/i);
  await expect(page.locator('#solve')).toBeEnabled();
}

async function openExample(page, workedKey) {
  const examplesMenu = page.locator('#examples');
  if (!(await examplesMenu.evaluate((el) => el.open))) {
    await examplesMenu.locator('summary').click();
  }
  const solveResponse = page.waitForResponse(
    (res) => res.url().endsWith('/api/solve') && res.request().method() === 'POST',
  );
  await examplesMenu.locator(`button[data-worked="${workedKey}"]`).click();
  const res = await solveResponse;
  expect(res.ok()).toBe(true);
  await waitForSolved(page);
}

test.describe('PE-05 · Pump efficiency, hydraulic power, and shaft power', () => {
  test('Parallel pumps PU1: hydraulic power default, efficiency edit, shaft power, Undo, and legacy save', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await waitForSolved(page);
    await openExample(page, 'parallel-pumps');

    await page.locator('#component').selectOption('PU1');
    const effInput = page.locator('#input-efficiency');
    await expect(effInput).toBeVisible();
    await expect(effInput).toHaveValue('');
    await expect(page.locator('#pump-power-readout')).toContainText(/Hydraulic power .* hp/);
    await expect(page.locator('#pump-power-readout')).not.toContainText('Shaft power');

    // Set pump efficiency to 75% and re-solve.
    await effInput.fill('75');
    await effInput.blur();
    await expect(page.locator('#selected-result-stale')).toBeVisible();

    const solveResponse = page.waitForResponse(
      (res) => res.url().endsWith('/api/solve') && res.request().method() === 'POST',
    );
    await page.locator('#solve').click();
    const res = await solveResponse;
    expect(res.ok()).toBe(true);
    const solved = await res.json();
    await waitForSolved(page);

    const pu1 = solved.pumps.find(({ id }) => id === 'PU1');
    expect(pu1.efficiency).toBeCloseTo(0.75, 6);
    expect(pu1.shaftPowerW).toBeCloseTo(pu1.hydraulicPowerW / 0.75, 4);
    await expect(page.locator('#pump-power-readout')).toContainText(/Hydraulic power .* hp · Shaft power .* hp \(75\.0%\)/);

    // Undo clears efficiency back to omitted (legacy save) and clears shaft power on re-solve.
    await page.locator('#undo-move').click();
    await expect(page.locator('#input-efficiency')).toHaveValue('');

    const fileMenu = page.locator('#file-menu');
    await fileMenu.locator('summary').click();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#save-model').click();
    const saved = JSON.parse(await readFile(await (await downloadPromise).path(), 'utf8'));
    expect(Object.hasOwn(saved.model.pumps.find(({ id }) => id === 'PU1'), 'efficiency')).toBe(false);

    expect(errors).toEqual([]);
  });
});
