import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function waitForSolved(page) {
  await expect(page.locator('#status-chip')).not.toHaveText(/Loading|Solving/);
  await expect(page.locator('#status-chip')).toHaveText(/Solved|warning|Warning|out of range/i);
  await expect(page.locator('#solve')).toBeEnabled();
}

async function saveProjectJson(page) {
  const fileMenu = page.locator('#file-menu');
  if (!(await fileMenu.evaluate((el) => el.open))) {
    await fileMenu.locator('summary').click();
  }
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#save-model').click();
  const download = await downloadPromise;
  return JSON.parse(await readFile(await download.path(), 'utf8'));
}

test.describe('PE-03 · Constant-K fittings and losses', () => {
  test('Six-pipe loop P2: add counted fittings, combine with manual K, solve, remove, and Undo', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await waitForSolved(page);

    await page.locator('#component').selectOption('P2');
    const combinedK = page.locator('#pipe-combined-k');
    await expect(combinedK).toContainText('Combined minor loss K: 0.00 (manual 0.00 + fittings 0.00)');

    // Edit manual minorLossK to 0.5 and verify live combined K readout.
    const manualKInput = page.locator('#input-minorLossK');
    await manualKInput.fill('0.5');
    await manualKInput.blur();
    await expect(combinedK).toContainText('Combined minor loss K: 0.50 (manual 0.50 + fittings 0.00)');

    // Add 90° standard elbow (K = 0.90) twice -> single row with count 2 (counted once).
    await page.locator('#fitting-type-select').selectOption('elbow-90-std');
    await page.locator('#add-fitting').click();
    await page.locator('#add-fitting').click();

    const elbowCount = page.locator('input[data-fitting-count="elbow-90-std"]');
    await expect(elbowCount).toHaveCount(1);
    await expect(elbowCount).toHaveValue('2');
    await expect(combinedK).toContainText('Combined minor loss K: 2.30 (manual 0.50 + fittings 1.80)');
    await expect(page.locator('#selected-result-stale')).toBeVisible();

    // Verify saved JSON keeps manual minorLossK and counted fittings separate.
    const savedWithFittings = await saveProjectJson(page);
    const savedP2 = savedWithFittings.model.pipes.find(({ id }) => id === 'P2');
    expect(savedP2.minorLossK).toBeCloseTo(0.5, 6);
    expect(savedP2.fittings).toEqual([{ type: 'elbow-90-std', count: 2 }]);

    // Re-solve and verify stale badge clears and combined K reaches EPANET.
    const solveResponse = page.waitForResponse(
      (res) => res.url().endsWith('/api/solve') && res.request().method() === 'POST',
    );
    await page.locator('#solve').click();
    const res = await solveResponse;
    expect(res.ok()).toBe(true);
    await waitForSolved(page);
    await expect(page.locator('#selected-result-stale')).toBeHidden();

    // Remove the fitting -> legacy save omits fittings array, combined K drops back to 0.50.
    await page.locator('button[data-remove-fitting="elbow-90-std"]').click();
    await expect(combinedK).toContainText('Combined minor loss K: 0.50 (manual 0.50 + fittings 0.00)');
    const savedWithoutFittings = await saveProjectJson(page);
    const p2Clean = savedWithoutFittings.model.pipes.find(({ id }) => id === 'P2');
    expect(Object.hasOwn(p2Clean, 'fittings')).toBe(false);

    // One Undo restores the removed fitting and clears the stale badge.
    await page.locator('#undo-move').click();
    await expect(page.locator('input[data-fitting-count="elbow-90-std"]')).toHaveValue('2');
    await expect(combinedK).toContainText('Combined minor loss K: 2.30 (manual 0.50 + fittings 1.80)');
    await expect(page.locator('#selected-result-stale')).toBeHidden();

    expect(errors).toEqual([]);
  });
});
