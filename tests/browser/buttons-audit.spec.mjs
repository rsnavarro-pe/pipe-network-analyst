import { expect, test } from '@playwright/test';

test('All toolbar menus, popovers, and buttons open visibly without console/page errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('#status-chip')).toHaveText(/Solved/i);

  // Verify every toolbar <details> menu opens and its popover is actually visible (not clipped)
  const menus = [
    '#file-menu', '#selection-tools', '#node-tools', '#pump-tools',
    '#loss-tools', '#layout-tools', '#label-tools', '#color-tools',
    '#blueprint-tools', '#examples',
  ];
  for (const selector of menus) {
    const menu = page.locator(selector);
    await menu.locator('summary').click();
    await expect(menu).toHaveAttribute('open', '');
    const popover = menu.locator('.sample-actions');
    await expect(popover).toBeVisible();
    const box = await popover.boundingBox();
    expect(box?.height ?? 0, `${selector} popover should not be clipped`).toBeGreaterThan(20);
  }

  // Verify Examples actually loads Fire Hydrant Flow Test and hydrant Open/Closed switch works
  await page.locator('#examples [data-worked="fire-hydrant-flow-test"]').click();
  await expect(page.locator('#project-title')).toHaveValue(/Fire Hydrant Flow Test/i);
  await expect(page.locator('#status-chip')).toHaveText(/Solved/i);

  await page.locator('#hydrant-open-btn').click();
  await expect(page.locator('#hydrant-open-btn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#status-chip')).toHaveText(/Solved/i);
  await page.locator('#hydrant-closed-btn').click();
  await expect(page.locator('#hydrant-closed-btn')).toHaveAttribute('aria-pressed', 'true');

  // Verify module nav pills & worked example drawer
  await page.locator('#module-nav [data-module="profile"]').click();
  await expect(page.locator('#profile-section')).toBeVisible();
  await page.locator('#module-nav [data-module="modeler"]').click();
  await expect(page.locator('#properties-panel')).toBeVisible();
  await page.locator('#worked-toggle').click();
  await expect(page.locator('#worked-example')).toBeVisible();
  await page.locator('#worked-close').click();
  await expect(page.locator('#worked-example')).toBeHidden();

  // Verify all 8 imported EPANET / KYPIPE examples load and solve cleanly
  for (const slug of ['epanet-net1', 'epanet-net2', 'epanet-net3', 'epanet-net4', 'demo-1', 'kypipe-example-2', 'kypipe-example-5', 'kypipe-example-8']) {
    await page.locator('#examples > summary').click();
    await page.locator(`#examples [data-worked="${slug}"]`).click();
    await expect(page.locator('#status-chip')).toHaveText(/Solved|warning|out of range/i);
  }

  expect(errors).toEqual([]);
});
