import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const FT_TO_M = 0.3048;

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

async function enableElevationLabels(page) {
  const labelMenu = page.locator('#label-tools');
  if (!(await labelMenu.evaluate((el) => el.open))) {
    await labelMenu.locator('summary').click();
  }
  const checkbox = page.locator('#show-elevation-labels');
  if (!(await checkbox.isChecked())) {
    await checkbox.check();
  }
  if (await labelMenu.evaluate((el) => el.open)) {
    await labelMenu.locator('summary').click();
  }
}

async function ensureSchematicVisible(page) {
  const schematicBtn = page.locator('[data-compact-panel="schematic"]');
  if (await schematicBtn.isVisible()) {
    if ((await schematicBtn.getAttribute('aria-pressed')) !== 'true') {
      await schematicBtn.click();
    }
    await expect(page.locator('#schematic-stage')).toBeVisible();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }
}

async function clickCanvasLocator(page, locator) {
  await locator.waitFor({ state: 'visible' });
  const box = await locator.boundingBox();
  expect(box, 'Expected visible bounding box on canvas').not.toBeNull();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

async function clickExposedStrokePoint(page, linkId) {
  const point = await page.evaluate((id) => {
    const mapRect = document.getElementById('network-map')?.getBoundingClientRect();
    const candidates = [...document.querySelectorAll(`#diagram [data-link-id="${CSS.escape(id)}"]`)];
    for (const el of candidates) {
      const geom = el.matches('path, line, polyline') ? el : el.querySelector('path, line, polyline');
      if (!geom || typeof geom.getTotalLength !== 'function') continue;
      const total = geom.getTotalLength();
      const ctm = geom.getScreenCTM();
      if (!ctm || !(total > 0)) continue;
      const svg = geom.ownerSVGElement;
      for (const frac of [0.5, 0.35, 0.65, 0.25, 0.75, 0.15, 0.85, 0.42, 0.58]) {
        const pt = geom.getPointAtLength(total * frac);
        const screenPt = svg.createSVGPoint();
        screenPt.x = pt.x;
        screenPt.y = pt.y;
        const { x, y } = screenPt.matrixTransform(ctm);
        if (mapRect && (x < mapRect.left + 2 || x > mapRect.right - 2 || y < mapRect.top + 2 || y > mapRect.bottom - 2)) {
          continue;
        }
        const hit = document.elementFromPoint(x, y);
        if (!hit || hit.closest('button')) continue;
        const linkEl = hit.closest('[data-link-id]');
        if (linkEl?.getAttribute('data-link-id') === id) {
          return { x, y };
        }
      }
    }
    return null;
  }, linkId);
  expect(point, `Could not find exposed clickable stroke point for ${linkId}`).not.toBeNull();
  await page.mouse.click(point.x, point.y);
}

async function openResultsView(page) {
  const compactResults = page.locator('[data-compact-panel="results"]');
  if (await compactResults.isVisible()) {
    await compactResults.click();
  } else {
    await page.locator('#results-tab').click();
  }
  await expect(page.locator('#results-panel')).toBeVisible();
}

async function openPropertiesView(page) {
  const compactProps = page.locator('[data-compact-panel="properties"]');
  if (await compactProps.isVisible()) {
    await compactProps.click();
  } else {
    await page.locator('#properties-tab').click();
  }
  await expect(page.locator('#properties-panel')).toBeVisible();
}

test.describe('PE-01 · Portable browser smoke suite', () => {
  test('Six-pipe loop: edit P2 marks results stale and one Undo restores input and freshness', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await waitForSolved(page);

    // Select P2 through the canvas.
    await clickExposedStrokePoint(page, 'P2');
    await expect(page.locator('#component')).toHaveValue('P2');

    const diameterInput = page.locator('#input-diameterM');
    const originalDiameter = Number(await diameterInput.inputValue());
    expect(originalDiameter).toBeCloseTo(6, 3);

    // Capture a retained solved reading in Properties before editing.
    const propsTextBefore = await page.locator('#properties').innerText();
    expect(propsTextBefore).toMatch(/gpm|ft\/s|L\/s/i);

    let extraSolveCalls = 0;
    page.on('request', (req) => {
      if (req.url().endsWith('/api/solve') && req.method() === 'POST') extraSolveCalls += 1;
    });

    // Edit P2 diameter by a nonzero amount in displayed units.
    await diameterInput.fill(String(originalDiameter + 2));
    await diameterInput.blur();

    // Verify Properties marks the previous solve Out of date while retaining values.
    await expect(page.locator('#selected-result-stale')).toBeVisible();
    await expect(page.locator('#selected-result-stale')).toHaveText('Out of date');
    const propsTextStale = await page.locator('#properties').innerText();
    expect(propsTextStale).toMatch(/gpm|ft\/s|L\/s/i);

    // Verify Results also marks the previous solve Out of date while retaining rows.
    await openResultsView(page);
    await expect(page.locator('#results-stale')).toBeVisible();
    await expect(page.locator('#results-stale')).toContainText('Out of date');
    await page.locator('#result-table').selectOption({ label: 'Pipes' });
    await expect(page.locator('#pipe-results tbody tr').first()).toBeVisible();

    // One Undo restores diameter and clears both stale badges without re-solving.
    await openPropertiesView(page);
    await page.locator('#undo-move').click();

    expect(Number(await diameterInput.inputValue())).toBeCloseTo(originalDiameter, 3);
    await expect(page.locator('#selected-result-stale')).toBeHidden();

    await openResultsView(page);
    await expect(page.locator('#results-stale')).toBeHidden();

    expect(extraSolveCalls).toBe(0);
    expect(errors).toEqual([]);
  });

  for (const viewport of [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'intermediate (~900 px)', width: 900, height: 800 },
  ]) {
    test(`ISO 07: actual canvas picking at ${viewport.name}`, async ({ page }) => {
      const errors = [];
      page.on('pageerror', (err) => errors.push(err.message));

      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/');
      await waitForSolved(page);

      await openExample(page, 'iso-07-fire-protection');
      await enableElevationLabels(page);

      // 1. Click P41 elevation annotation and verify P41 opens in Properties.
      await ensureSchematicVisible(page);
      await clickCanvasLocator(page, page.locator('[data-elevation-element="P41"]'));
      await expect(page.locator('#properties-panel')).toBeVisible();
      await expect(page.locator('#component')).toHaveValue('P41');

      // 2. Select N43 tank, N75 sprinkler, PU40 pump, PRV27 valve via visible canvas targets.
      for (const id of ['N43', 'N75', 'PU40', 'PRV27']) {
        await ensureSchematicVisible(page);
        const labelTarget = page.locator(`#map-labels [data-element="${id}"]`).first();
        if (await labelTarget.isVisible()) {
          await clickCanvasLocator(page, labelTarget);
        } else {
          await clickExposedStrokePoint(page, id);
        }
        await expect(page.locator('#properties-panel')).toBeVisible();
        await expect(page.locator('#component')).toHaveValue(id);
      }

      // 3. Select an exposed part of the P6 stroke on the canvas.
      await ensureSchematicVisible(page);
      await clickExposedStrokePoint(page, 'P6');
      await expect(page.locator('#properties-panel')).toBeVisible();
      await expect(page.locator('#component')).toHaveValue('P6');

      expect(errors).toEqual([]);
    });
  }

  test('ISO 07: atomic P41 riser edit, Undo, Redo, and re-solve', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await waitForSolved(page);

    await openExample(page, 'iso-07-fire-protection');
    await enableElevationLabels(page);

    await clickCanvasLocator(page, page.locator('[data-elevation-element="P41"]'));
    await expect(page.locator('#component')).toHaveValue('P41');

    const riseInput = page.locator('#input-riser-rise');
    const lengthInput = page.locator('#input-lengthM');
    expect(Number(await riseInput.inputValue())).toBeCloseTo(10, 3);
    expect(Number(await lengthInput.inputValue())).toBeCloseTo(10, 3);

    // Edit P41 rise from 10 ft to 12 ft.
    await riseInput.fill('12');
    await riseInput.blur();

    expect(Number(await riseInput.inputValue())).toBeCloseTo(12, 3);
    expect(Number(await lengthInput.inputValue())).toBeCloseTo(12, 3);
    await expect(page.locator('#selected-result-stale')).toBeVisible();

    // Verify paired stored inputs via saved project JSON before re-solving.
    const fileMenu = page.locator('#file-menu');
    await fileMenu.locator('summary').click();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#save-model').click();
    const download = await downloadPromise;
    const savedPath = await download.path();
    const savedProject = JSON.parse(await readFile(savedPath, 'utf8'));
    const savedP41 = savedProject.model.pipes.find(({ id }) => id === 'P41');
    const savedN47 = savedProject.model.nodes.find(({ id }) => id === 'N47');
    const savedN51 = savedProject.model.nodes.find(({ id }) => id === 'N51');
    expect(savedP41.lengthM).toBeCloseTo(12 * FT_TO_M, 5);
    expect(savedN51.elevationM).toBeCloseTo(12 * FT_TO_M, 5);
    expect(savedN47.elevationM).toBeCloseTo(0, 5);

    // One Undo restores both P41 length and N51 elevation to 10 ft and clears stale badge.
    await page.locator('#undo-move').click();
    expect(Number(await riseInput.inputValue())).toBeCloseTo(10, 3);
    expect(Number(await lengthInput.inputValue())).toBeCloseTo(10, 3);
    await expect(page.locator('#selected-result-stale')).toBeHidden();

    // Redo restores 12 ft and marks results stale again.
    await page.locator('#redo-move').click();
    expect(Number(await riseInput.inputValue())).toBeCloseTo(12, 3);
    expect(Number(await lengthInput.inputValue())).toBeCloseTo(12, 3);
    await expect(page.locator('#selected-result-stale')).toBeVisible();

    // Re-solve and verify the submitted payload and cleared stale warning.
    let submittedModel = null;
    const solveResponse = page.waitForResponse((res) => {
      if (res.url().endsWith('/api/solve') && res.request().method() === 'POST') {
        submittedModel = JSON.parse(res.request().postData() ?? 'null');
        return true;
      }
      return false;
    });
    await page.locator('#solve').click();
    const res = await solveResponse;
    expect(res.ok()).toBe(true);
    await waitForSolved(page);

    expect(submittedModel).not.toBeNull();
    expect(submittedModel.pipes.find(({ id }) => id === 'P41').lengthM).toBeCloseTo(12 * FT_TO_M, 5);
    expect(submittedModel.nodes.find(({ id }) => id === 'N51').elevationM).toBeCloseTo(12 * FT_TO_M, 5);
    expect(submittedModel.nodes.find(({ id }) => id === 'N47').elevationM).toBeCloseTo(0, 5);
    await expect(page.locator('#selected-result-stale')).toBeHidden();

    expect(errors).toEqual([]);
  });
});
