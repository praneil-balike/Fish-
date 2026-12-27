import { test, expect } from '@playwright/test';

test('six independent browsers play, counter, reconnect and reach five on desktop and mobile', async ({ browser }) => {
  const contexts = [], pages = [];
  try {
    for (let i=0;i<6;i++) { const context = await browser.newContext({ viewport: i === 5 ? { width: 390, height: 844 } : { width: 1280, height: 900 } }); contexts.push(context); const page = await context.newPage(); page.on('dialog', dialog => dialog.accept()); pages.push(page); }
    await pages[0].goto('/');
    await pages[0].getByPlaceholder('What should we call you?').fill('Captain');
    await pages[0].getByRole('button', { name: /Create a room/ }).click();
    await expect(pages[0].getByText('Gather your school.')).toBeVisible();
    const invite = pages[0].url();
    for (let i=1;i<6;i++) {
      await pages[i].goto(invite);
      await pages[i].getByPlaceholder('e.g. Maya').fill(`Player ${i}`);
      await pages[i].getByLabel('Team seat').selectOption(['A1','B1','A2','B2','A3','B3'][i]);
      await pages[i].getByRole('button', { name: 'Take this seat →' }).click();
      await expect(pages[i].getByText('Gather your school.')).toBeVisible();
    }
    await expect(pages[0].getByRole('button', { name: 'Deal the cards →' })).toBeEnabled();
    await pages[0].getByRole('button', { name: 'Deal the cards →' }).click();
    for (const page of pages) await expect(page.locator('.playing-card')).toHaveCount(9);
    await pages[0].screenshot({ path: 'test-results/desktop-game.png', fullPage: true });
    await pages[5].screenshot({ path: 'test-results/mobile-game.png', fullPage: true });
    const mobileWidth = await pages[5].evaluate(() => ({ body: document.documentElement.scrollWidth, viewport: innerWidth }));
    expect(mobileWidth.body).toBeLessThanOrEqual(mobileWidth.viewport);
    const asker = await (async () => { for (const page of pages) if (await page.getByRole('heading', { name: 'Your turn' }).count()) return page; throw Error('No active player'); })();
    const askButton = asker.locator('.action-panel').first().getByRole('button', { name: /^Ask / });
    await askButton.focus(); expect(await askButton.evaluate(el => document.activeElement === el)).toBe(true);
    await asker.keyboard.press('Enter');
    for (const page of pages) await expect(page.locator('.history-entry.ask')).toHaveCount(1);
    const callButton = pages[0].getByRole('button', { name: /^Call Fish for/ });
    await callButton.focus(); expect(await callButton.evaluate(el => document.activeElement === el)).toBe(true);
    await pages[0].keyboard.press('Enter');
    await expect(pages[0].getByText('Who holds each card?')).toBeVisible();
    const firstTeam = pages[0].locator('.assignment-card select');
    for (let i=0;i<6;i++) await firstTeam.nth(i).selectOption('A1');
    await pages[0].getByRole('button', { name: 'Submit exact owners →' }).click();
    await expect(pages[0].locator('.history-entry.resolve')).toHaveCount(1);
    await pages[0].getByRole('button', { name: /No Fish/ }).first().click();
    await pages[0].getByRole('button', { name: /^Call No Fish for/ }).click();
    await expect(pages[1].getByRole('button', { name: 'Counter with Fish →' })).toBeVisible();
    await pages[1].getByRole('button', { name: 'Counter with Fish →' }).click();
    await expect(pages[1].getByText('Who holds each card?')).toBeVisible();
    for (let i=0;i<6;i++) await pages[1].locator('.assignment-card select').nth(i).selectOption('B1');
    await pages[1].getByRole('button', { name: 'Submit exact owners →' }).click();
    await expect(pages[0].locator('.history-entry.resolve')).toHaveCount(2);
    const handCount = await pages[2].locator('.playing-card').count();
    await pages[2].reload();
    await expect(pages[2].locator('.playing-card')).toHaveCount(handCount);
    for (let i=0;i<6;i++) {
      if (await pages[0].locator('.result-panel').count()) break;
      if (await pages[0].locator('.endgame-panel').count()) {
        const volunteer = await (async () => { for (const page of pages) if (await page.getByRole('button', { name: /final declarations/ }).count()) return page; })();
        await volunteer.getByRole('button', { name: /final declarations/ }).click();
        while (!(await pages[0].locator('.result-panel').count())) { const selects = volunteer.locator('.assignment-card select'); for (let j=0;j<6;j++) await selects.nth(j).selectOption({ index: 1 }); await volunteer.getByRole('button', { name: 'Submit exact owners →' }).click(); }
        break;
      }
      await pages[0].getByRole('button', { name: /^Call Fish for/ }).click();
      for (let j=0;j<6;j++) await pages[0].locator('.assignment-card select').nth(j).selectOption('A1');
      await pages[0].getByRole('button', { name: 'Submit exact owners →' }).click();
    }
    await expect(pages[0].locator('.result-panel')).toBeVisible();
    await pages[0].getByRole('button', { name: 'Play again →' }).click();
    await expect(pages[0].getByText('Gather your school.')).toBeVisible();
  } finally { await Promise.all(contexts.map(context => context.close())); }
});
