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

test.describe('PE-02 · Pipe one-way check valve', () => {
  test('ISO 07 P44: toggle checkValve, verify legacy save, Undo/Redo, and reverse-head flow', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await waitForSolved(page);
    await openExample(page, 'iso-07-fire-protection');

    // Select P44 and verify check valve UI and From -> To direction.
    await page.locator('#component').selectOption('P44');
    const checkBox = page.locator('#input-checkValve');
    await expect(checkBox).toBeVisible();
    await expect(checkBox).toBeChecked();
    await expect(page.locator('label[for="input-checkValve"]')).toContainText('One-way check valve (N29 → N50)');
    await expect(page.locator('#properties')).toContainText('N29 → N50 · Check valve');

    // Disable check valve: marks stale, updates subtitle, and omits checkValve in saved JSON.
    await checkBox.uncheck();
    await expect(checkBox).not.toBeChecked();
    await expect(page.locator('#properties')).not.toContainText('N29 → N50 · Check valve');
    await expect(page.locator('#selected-result-stale')).toBeVisible();

    const fileMenu = page.locator('#file-menu');
    await fileMenu.locator('summary').click();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#save-model').click();
    const download = await downloadPromise;
    const saved = JSON.parse(await readFile(await download.path(), 'utf8'));
    const savedP44 = saved.model.pipes.find(({ id }) => id === 'P44');
    expect(Object.hasOwn(savedP44, 'checkValve')).toBe(false);

    // One Undo restores checkValve=true and clears stale badge without re-solving.
    await page.locator('#undo-move').click();
    await expect(page.locator('#input-checkValve')).toBeChecked();
    await expect(page.locator('#properties')).toContainText('N29 → N50 · Check valve');
    await expect(page.locator('#selected-result-stale')).toBeHidden();

    // Redo disables checkValve again; re-solving under reverse driving head admits negative flow.
    await page.locator('#redo-move').click();
    await expect(page.locator('#input-checkValve')).not.toBeChecked();
    await expect(page.locator('#selected-result-stale')).toBeVisible();

    const solveResponse = page.waitForResponse(
      (res) => res.url().endsWith('/api/solve') && res.request().method() === 'POST',
    );
    await page.locator('#solve').click();
    const res = await solveResponse;
    expect(res.ok()).toBe(true);
    const solved = await res.json();
    await waitForSolved(page);

    const p44Open = solved.pipes.find(({ id }) => id === 'P44');
    expect(p44Open.flowM3s).toBeLessThan(-1e-4);
    await expect(page.locator('#selected-result-stale')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('Fluid Zones example: checkValve control respects fluid-zone restriction', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await waitForSolved(page);
    await openExample(page, 'fluid-zones-common-14');

    await page.locator('#component').selectOption('P1');
    const checkBox = page.locator('#input-checkValve');
    await expect(checkBox).toBeVisible();
    await expect(checkBox).not.toBeChecked();
    await expect(checkBox).toBeDisabled();
    await expect(page.locator('#check-valve-help')).toContainText('EPANET solver');
    expect(errors).toEqual([]);
  });
});
