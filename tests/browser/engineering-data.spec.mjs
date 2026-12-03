import { expect, test } from '@playwright/test';

async function waitForSolved(page) {
  await expect(page.locator('#status-chip')).not.toHaveText(/Loading|Solving/);
  await expect(page.locator('#status-chip')).toHaveText(/Solved|warning|Warning|out of range/i);
  await expect(page.locator('#solve')).toBeEnabled();
}

test.describe('Engineering Data Libraries & Pipe Re/f Readouts', () => {
  test('Pipe material/size preset updates diameter & roughness atomically; Re and f appear in Results', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await waitForSolved(page);

    // Check Re and Friction f appear in Pipe Results table.
    await page.locator('#results-tab').click();
    await page.locator('#result-table').selectOption({ label: 'Pipes' });
    await expect(page.locator('#pipe-results thead')).toContainText('Reynolds');
    await expect(page.locator('#pipe-results thead')).toContainText('Friction f');

    // Switch to Properties, select P2, apply PVC Sch 40 4" preset, and verify atomic Undo.
    await page.locator('#properties-tab').click();
    await page.locator('#component').selectOption('P2');
    const origDiam = Number(await page.locator('#input-diameterM').inputValue());

    await page.locator('#pipe-material-preset').selectOption('pvc-sch40');
    await page.locator('#pipe-size-preset').selectOption({ label: '4" (ID 4.012 in)' });
    await page.locator('#apply-pipe-preset').click();

    expect(Number(await page.locator('#input-diameterM').inputValue())).toBeCloseTo(4.012, 2);
    await expect(page.locator('#selected-result-stale')).toBeVisible();

    await page.locator('#undo-move').click();
    expect(Number(await page.locator('#input-diameterM').inputValue())).toBeCloseTo(origDiam, 3);
    await expect(page.locator('#selected-result-stale')).toBeHidden();

    // Add a Standard Fluid preset zone and verify it appears in Fluid zones.
    const fluidDetails = page.locator('#fluid-zones');
    await fluidDetails.locator('summary').click();
    await page.locator('#fluid-preset-select').selectOption('glycol-30-20c');
    await page.locator('#add-fluid-preset').click();
    await expect(fluidDetails).toContainText('30% Ethylene Glycol (20 °C)');

    // Flip pipe P2 direction (N2 -> N3 becomes N3 -> N2) and verify one Undo restores it.
    await page.locator('#component').selectOption('P2');
    await expect(page.locator('#properties')).toContainText('N2 → N3');
    await page.locator('#flip-pipe-direction').click();
    await expect(page.locator('#properties')).toContainText('N3 → N2');
    await page.locator('#undo-move').click();
    await expect(page.locator('#properties')).toContainText('N2 → N3');

    // Open Parallel pumps, verify NPSHa & annual energy, and scale PU1 curve by 0.9 with Undo.
    const examplesMenu = page.locator('#examples');
    await examplesMenu.locator('summary').click();
    page.once('dialog', (dialog) => dialog.accept());
    const solveRes = page.waitForResponse((res) => res.url().endsWith('/api/solve') && res.request().method() === 'POST');
    await examplesMenu.locator('button[data-worked="parallel-pumps"]').click();
    expect((await solveRes).ok()).toBe(true);
    await waitForSolved(page);

    await page.locator('#component').selectOption('PU1');
    await expect(page.locator('#pump-power-readout')).toContainText(/NPSHa .* ft/);
    await expect(page.locator('#pump-power-readout')).toContainText(/kWh\/yr/);
    await page.locator('#input-pump-scale').fill('0.9');
    await page.locator('#apply-pump-scale').click();
    await expect(page.locator('#selected-result-stale')).toBeVisible();
    await page.locator('#undo-move').click();
    await expect(page.locator('#selected-result-stale')).toBeHidden();

    expect(errors).toEqual([]);
  });
});
