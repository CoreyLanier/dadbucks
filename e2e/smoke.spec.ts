import { expect, test } from '@playwright/test';

test.describe('Dadbucks mobile E2E smoke suite', () => {
  test('Kid checklist submission -> Parent approve -> Ledger attribution', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Try Interactive Demo/i }).click();
    await expect(page.getByText('Family Treasury')).toBeVisible();

    // Switch to Leo (Junior Mode)
    await page.locator('.demo-bar').getByRole('button', { name: /Leo/i }).click();
    await page.locator('.app-nav').getByRole('button', { name: /Chores/i }).click();

    // Complete Bedtime Reset checklist steps
    const group = page.getByRole('group', { name: 'Bedtime Reset checklist' });
    const checkboxes = group.getByRole('checkbox');
    const count = await checkboxes.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      await checkboxes.nth(i).click();
    }

    const card = group.locator('xpath=ancestor::div[contains(@class,"card")][1]');
    await card.getByRole('button', { name: /I Did It!/i }).click();
    await page.getByRole('button', { name: /Confirm Done!/i }).click();
    await expect(page.getByRole('button', { name: /Undo/i })).toBeVisible();

    // Switch back to Parent, approve Bedtime Reset, verify Ledger attribution
    await page.locator('.demo-bar').getByRole('button', { name: 'Parent' }).click();
    const row = page.locator('.inbox-row', { hasText: 'Bedtime Reset' }).first();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: /Approve/i }).click();

    await page.locator('.app-nav').getByRole('button', { name: /Ledger/i }).click();
    await expect(page.getByText(/by Parent \(Demo\)/i).first()).toBeVisible();
  });

  test('Shared-Tablet Kiosk Mode with 4-digit Parent PIN', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Try Interactive Demo/i }).click();

    // Set PIN 1234 and launch Family Kiosk Mode
    await page.getByRole('button', { name: 'Open room settings' }).click();
    await page.getByRole('tab', { name: /Family & Kiosk/i }).click();
    await page.getByPlaceholder(/Set 4-digit PIN/i).fill('1234');
    await page.getByRole('button', { name: 'Save PIN' }).click();
    await page.getByRole('button', { name: 'Launch Family Kiosk' }).click();

    await expect(page.getByText(/Who's checking in\?/i)).toBeVisible();
    await page.getByRole('button', { name: /Maya/i }).click();
    await expect(page.getByText(/Maya’s Dadbucks/i)).toBeVisible();

    await page.getByRole('button', { name: 'Switch Kid' }).click();
    await expect(page.getByText(/Who's checking in\?/i)).toBeVisible();

    await page.getByRole('button', { name: 'Parent' }).click();
    for (const d of ['1', '2', '3', '4']) {
      await page.getByRole('dialog', { name: /Enter Parent PIN/i }).getByRole('button', { name: d, exact: true }).click();
    }
    await expect(page.getByText('Family Treasury')).toBeVisible();
  });

  test('Phase 2A: Economy Health panel, Named Big Goal pricer, and Chore cloning', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Try Interactive Demo/i }).click();

    // Open Central Bank Economy Health panel
    await page.getByRole('button', { name: /Economy/i }).click();
    await expect(page.getByText('Central Bank Economy Health')).toBeVisible();
    await expect(page.getByText(/Guided Habit Graduation Assistant/i)).toBeVisible();

    // Switch to Maya and test Named Big Goal pricer ($50 -> 500 DB at 10 DB/$1)
    await page.locator('.demo-bar').getByRole('button', { name: /Maya/i }).click();
    await page.getByRole('button', { name: /Edit Goal|Custom Goal/i }).click();
    await page.getByPlaceholder('e.g. 50').fill('50');
    await expect(page.getByText(/10 DB\/\$1 → 500 DB/i)).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();

    // Switch back to Parent -> Chores -> Clone a chore
    await page.locator('.demo-bar').getByRole('button', { name: 'Parent' }).click();
    await page.locator('.app-nav').getByRole('button', { name: /Chores/i }).click();
    await page.getByRole('button', { name: /Clone /i }).first().click();
    await expect(page.getByRole('dialog', { name: 'New chore' })).toBeVisible();
    await expect(page.getByPlaceholder(/Empty Dishwasher/i)).toHaveValue(/\(Copy\)/);
    await page.getByRole('button', { name: 'Cancel' }).click();

    // Verify Phase 2B Quiet Hours & Push settings exist in Room Settings
    await page.getByRole('button', { name: 'Open room settings' }).click();
    await expect(page.getByText(/Background Push & Quiet Hours/i)).toBeVisible();
    await expect(page.getByText(/Mute background Web Push during Quiet Hours/i)).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();

    // Verify Phase 3: Sunday Family Mint Review modal
    await page.locator('.app-nav').getByRole('button', { name: /Dashboard/i }).click();
    await page.getByRole('button', { name: /Sunday Mint Review/i }).click();
    await expect(page.getByRole('dialog', { name: 'Sunday Family Mint Review' })).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();

    // Switch to Maya -> Open Golden Envelope & Mint Wardrobe
    await page.locator('.demo-bar').getByRole('button', { name: /Maya/i }).click();
    await page.getByRole('button', { name: /Open Envelope/i }).click();
    await expect(page.getByText(/Golden Envelope Opened!/i)).toBeVisible();

    await page.getByRole('button', { name: /Customize banknote theme/i }).click();
    await expect(page.getByRole('dialog', { name: /Mint Wardrobe/i })).toBeVisible();
  });
});
