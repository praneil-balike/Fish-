import { test, expect } from '@playwright/test';

test('host fills bot seats, edits difficulty, and deals on desktop and mobile', async ({ browser }) => {
  const desktop = await browser.newContext({ viewport:{ width:1280, height:900 } });
  try {
    const page = await desktop.newPage();
    await page.goto('/');
    await page.getByPlaceholder('What should we call you?').fill('Captain');
    await page.getByRole('button', { name:/Create a room/ }).click();
    await expect(page.getByText('Set the table.')).toBeVisible();
    await page.getByRole('combobox', { name:'Difficulty' }).selectOption('Hard');
    await page.getByRole('button', { name:'Fill empty seats with bots' }).click();
    await expect(page.locator('.lobby-seat.bot-occupied')).toHaveCount(5);
    await expect(page.getByText('BOT · Hard')).toHaveCount(5);
    await page.screenshot({ path:'test-results/desktop-bot-lobby.png', fullPage:true });
    await page.setViewportSize({ width:390, height:844 });
    await page.screenshot({ path:'test-results/mobile-bot-lobby.png', fullPage:true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.setViewportSize({ width:320, height:700 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.setViewportSize({ width:1280, height:900 });
    await page.getByRole('combobox', { name:'Bubbles difficulty' }).selectOption('Custom');
    await expect(page.locator('.bot-editor-detail')).toHaveCount(1);
    await page.locator('.bot-editor-detail input[type="range"]').first().fill('80');
    await page.setViewportSize({ width:390, height:844 });
    await page.screenshot({ path:'test-results/mobile-custom-bot.png', fullPage:true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.setViewportSize({ width:320, height:700 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.setViewportSize({ width:1280, height:900 });
    await page.getByRole('button', { name:'Save settings' }).click();
    await expect(page.getByText('BOT · Custom')).toHaveCount(1);
    await page.getByRole('button', { name:'Deal the cards →' }).click();
    await expect(page.locator('.playing-card')).toHaveCount(9);
    await expect(page.locator('.review-panel')).toBeVisible();
    await expect(page.locator('.seat .review-ready-mark')).toHaveCount(5);
    await page.screenshot({ path:'test-results/desktop-bot-hand-review.png', fullPage:true });
    await page.locator('.review-panel').getByRole('button', { name:/ready/ }).click();
    await expect(page.locator('.review-panel')).toHaveCount(0);
    await expect(page.locator('.seat .bot-fish')).toHaveCount(5);
    await page.screenshot({ path:'test-results/desktop-bot-game.png', fullPage:true });
  } finally { await desktop.close(); }
});
