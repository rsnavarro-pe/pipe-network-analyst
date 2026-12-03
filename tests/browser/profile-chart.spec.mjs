import { expect, test } from '@playwright/test';

async function waitForSolved(page) {
  await expect(page.locator('#status-chip')).not.toHaveText(/Loading|Solving/);
  await expect(page.locator('#status-chip')).toHaveText(/Solved|warning|Warning|out of range/i);
  await expect(page.locator('#solve')).toBeEnabled();
}

test.describe('Section 3 · HGL / EGL Profile Chart', () => {
  test('Six-pipe loop: HGL/EGL profile renders elevation, HGL, and EGL lines and updates on node change', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await waitForSolved(page);

    await page.locator('#results-tab').click();
    await page.locator('#result-table').selectOption('profile');
    await expect(page.locator('#profile-section')).toBeVisible();

    const svg = page.locator('#profile-chart-host svg.profile-chart-svg');
    await expect(svg).toBeVisible();
    await expect(svg.locator('[data-profile-line="hgl"]')).toHaveCount(1);
    await expect(svg.locator('[data-profile-line="egl"]')).toHaveCount(1);
    await expect(svg.locator('[data-profile-line="elevation"]')).toHaveCount(1);

    // Change end node to N3 and confirm chart re-renders with N3 label.
    await page.locator('#profile-end').selectOption('N3');
    await expect(svg).toContainText('N3');

    expect(errors).toEqual([]);
  });
});
