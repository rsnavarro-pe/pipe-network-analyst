import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function waitForSolved(page) {
  await expect(page.locator('#status-chip')).not.toHaveText(/Loading|Solving/);
  await expect(page.locator('#status-chip')).toHaveText(/Solved|warning|Warning|out of range/i);
  await expect(page.locator('#solve')).toBeEnabled();
}

test.describe('EPANET .INP Import & Export', () => {
  test('Save .INP downloads valid EPANET file and Open .INP reloads and solves it', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await waitForSolved(page);

    const fileMenu = page.locator('#file-menu');
    await fileMenu.locator('summary').click();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#save-inp').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.inp$/i);
    const inpPath = await download.path();
    const inpContent = await readFile(inpPath, 'utf8');
    expect(inpContent).toContain('[JUNCTIONS]');
    expect(inpContent).toContain('[PIPES]');
    expect(inpContent).toContain('[COORDINATES]');

    // Re-open the exported .INP file via unified #model-file and verify it solves cleanly.
    const solveRes = page.waitForResponse((res) => res.url().endsWith('/api/solve') && res.request().method() === 'POST');
    await page.locator('#model-file').setInputFiles(inpPath);
    expect((await solveRes).ok()).toBe(true);
    await waitForSolved(page);

    expect(errors).toEqual([]);
  });
});
