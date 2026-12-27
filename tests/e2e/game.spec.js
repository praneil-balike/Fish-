import { test, expect } from '@playwright/test';

test('six independent browsers play, counter, reconnect and reach five on desktop and mobile', async ({ browser }) => {
  test.setTimeout(90_000);
  const contexts = [], pages = [];
  try {
    for (let i=0;i<6;i++) { const context = await browser.newContext({ viewport: i === 5 ? { width: 390, height: 844 } : { width: 1280, height: 900 } }); contexts.push(context); const page = await context.newPage(); page.on('dialog', dialog => dialog.accept()); pages.push(page); }
    await pages[0].goto('/');
    await pages[0].screenshot({ path: 'test-results/desktop-landing.png', fullPage: true });
    await pages[5].goto('/');
    await pages[5].screenshot({ path: 'test-results/mobile-landing.png', fullPage: true });
    await pages[0].getByPlaceholder('What should we call you?').fill('Captain');
    await pages[0].getByRole('button', { name: /Create a room/ }).click();
    await expect(pages[0].getByText('Set the table.')).toBeVisible();
    const invite = pages[0].url();
    for (let i=1;i<6;i++) {
      await pages[i].goto(invite);
      if (i === 1) await pages[i].screenshot({ path: 'test-results/desktop-join.png', fullPage: true });
      if (i === 5) await pages[i].screenshot({ path: 'test-results/mobile-join.png', fullPage: true });
      await pages[i].getByPlaceholder('e.g. Maya').fill(`Player ${i}`);
      await pages[i].getByLabel('Team seat').selectOption(['A1','B1','A2','B2','A3','B3'][i]);
      await pages[i].getByRole('button', { name: 'Take this seat →' }).click();
      await expect(pages[i].getByText('Set the table.')).toBeVisible();
    }
    await pages[0].screenshot({ path: 'test-results/desktop-lobby.png', fullPage: true });
    await pages[5].screenshot({ path: 'test-results/mobile-lobby.png', fullPage: true });
    await expect(pages[0].getByRole('button', { name: 'Deal the cards →' })).toBeEnabled();
    await pages[0].getByRole('button', { name: 'Deal the cards →' }).click();
    for (const page of pages) await expect(page.locator('.playing-card')).toHaveCount(9);
    for (const page of pages) {
      await expect(page.locator('.review-panel')).toBeVisible();
      await expect(page.locator('.ask-panel, .declaration')).toHaveCount(0);
      await expect(page.locator('.playing-card.selectable')).toHaveCount(0);
    }
    await pages[0].waitForTimeout(450);
    await pages[0].screenshot({ path: 'test-results/desktop-hand-review.png', fullPage: true });
    await pages[5].screenshot({ path: 'test-results/mobile-hand-review.png', fullPage: true });
    await pages[5].setViewportSize({ width:320, height:700 });
    expect(await pages[5].evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await pages[5].screenshot({ path: 'test-results/mobile-320-hand-review.png', fullPage:true });
    await pages[5].setViewportSize({ width:390, height:844 });
    for (const page of pages.slice(0, 5)) {
      await page.locator('.review-panel').getByRole('button', { name:/ready/ }).click();
      await expect(page.locator('.review-panel').getByRole('button')).toHaveCount(0);
    }
    await expect(pages[0].locator('.review-panel')).toBeVisible();
    await pages[5].locator('.review-panel').getByRole('button', { name:/ready/ }).click();
    for (const page of pages) await expect(page.locator('.review-panel')).toHaveCount(0);
    await pages[0].screenshot({ path: 'test-results/desktop-game.png', fullPage: true });
    await pages[5].screenshot({ path: 'test-results/mobile-game.png', fullPage: true });
    await pages[5].getByRole('button', { name: 'Rules' }).click();
    await expect(pages[5].getByRole('dialog', { name: 'Game rules' })).toBeVisible();
    await expect(pages[5].getByRole('button', { name: 'Close rules' })).toBeFocused();
    await pages[5].keyboard.press('Escape');
    await expect(pages[5].getByRole('dialog', { name: 'Game rules' })).toHaveCount(0);
    await expect(pages[5].getByRole('button', { name: 'Rules' })).toBeFocused();
    const mobileWidth = await pages[5].evaluate(() => ({ body: document.documentElement.scrollWidth, viewport: innerWidth }));
    expect(mobileWidth.body).toBeLessThanOrEqual(mobileWidth.viewport);
    await pages[5].setViewportSize({ width: 320, height: 700 });
    expect(await pages[5].evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await pages[5].screenshot({ path: 'test-results/mobile-320-game.png', fullPage: true });
    await pages[5].setViewportSize({ width: 390, height: 844 });
    const asker = await (async () => { for (const page of pages) if (await page.getByRole('heading', { name: 'Your turn' }).count()) return page; throw Error('No active player'); })();
    await asker.setViewportSize({ width: 390, height: 844 });
    await asker.screenshot({ path: 'test-results/mobile-active-ask.png', fullPage: true });
    await asker.setViewportSize({ width: 1280, height: 900 });
    const chosenCard = asker.locator('.playing-card.selectable').first();
    const chosenSet = (await chosenCard.getAttribute('aria-label')).replace('Choose ', '').replace(' for your ask', '');
    await chosenCard.click();
    await expect(chosenCard).toHaveAttribute('aria-pressed', 'true');
    expect(await asker.getByLabel('Choose a set in your hand').evaluate(el => el.selectedOptions[0].text)).toBe(chosenSet);
    const askButton = asker.locator('.action-panel').first().getByRole('button', { name: /^Ask / });
    await askButton.focus(); expect(await askButton.evaluate(el => document.activeElement === el)).toBe(true);
    await asker.keyboard.press('Enter');
    for (const page of pages) await expect(page.locator('.ask-flash')).toBeVisible();
    await expect(pages[0].getByText('Table history')).toHaveCount(0);
    await expect(asker.locator('.ask-flash')).toHaveCount(0, { timeout: 6500 });
    const callButton = pages[0].getByRole('button', { name: /^Call Fish for/ });
    await callButton.focus(); expect(await callButton.evaluate(el => document.activeElement === el)).toBe(true);
    await pages[0].keyboard.press('Enter');
    await expect(pages[0].getByText('Who holds each card?')).toBeVisible();
    await pages[0].screenshot({ path: 'test-results/desktop-declaration.png', fullPage: true });
    await pages[0].setViewportSize({ width: 390, height: 844 });
    await pages[0].screenshot({ path: 'test-results/mobile-declaration.png', fullPage: true });
    await pages[0].setViewportSize({ width: 1280, height: 900 });
    const firstTeam = pages[0].locator('.assignment-card select');
    for (let i=0;i<6;i++) await firstTeam.nth(i).selectOption('A1');
    await pages[0].getByRole('button', { name: 'Review exact owners →' }).click();
    await expect(pages[0].locator('.assignment-review > div')).toHaveCount(6);
    await pages[0].getByRole('button', { name: 'Submit exact owners →' }).click();
    await expect(pages[0].locator('.set-token.reef, .set-token.current')).toHaveCount(1);
    await expect(pages[0].locator('.resolve-flash .flash-cards > div')).toHaveCount(6);
    await pages[0].getByRole('button', { name: /No Fish/ }).first().click();
    await pages[0].getByRole('button', { name: /^Call No Fish for/ }).click();
    await expect(pages[1].getByRole('button', { name: 'Counter with Fish →' })).toBeVisible();
    await pages[5].screenshot({ path: 'test-results/mobile-counter.png', fullPage: true });
    expect(await pages[5].getByRole('button', { name: 'Counter with Fish →' }).evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThan(844);
    await pages[1].getByRole('button', { name: 'Counter with Fish →' }).click();
    await expect(pages[1].getByText('Who holds each card?')).toBeVisible();
    for (let i=0;i<6;i++) await pages[1].locator('.assignment-card select').nth(i).selectOption('B1');
    await pages[1].getByRole('button', { name: 'Review exact owners →' }).click();
    await pages[1].getByRole('button', { name: 'Submit exact owners →' }).click();
    await expect(pages[0].locator('.set-token.reef, .set-token.current')).toHaveCount(2);
    const handCount = await pages[2].locator('.playing-card').count();
    await pages[2].reload();
    await expect(pages[2].locator('.playing-card')).toHaveCount(handCount);
    await expect(pages[2].locator('.ask-flash, .resolve-flash')).toHaveCount(0);
    for (let i=0;i<6;i++) {
      await expect(pages[0].locator('.result-panel, .declaration, .endgame-panel').first()).toBeVisible();
      if (await pages[0].locator('.result-panel').count()) break;
      if (await pages[0].locator('.endgame-panel').count()) {
        const volunteer = await (async () => { for (const page of pages) if (await page.getByRole('button', { name: /final declarations/ }).count()) return page; })();
        await volunteer.getByRole('button', { name: /final declarations/ }).click();
        while (!(await pages[0].locator('.result-panel').count())) { const selects = volunteer.locator('.assignment-card select'); for (let j=0;j<6;j++) await selects.nth(j).selectOption({ index: 1 }); await volunteer.getByRole('button', { name: 'Review exact owners →' }).click(); await volunteer.getByRole('button', { name: 'Submit exact owners →' }).click(); }
        break;
      }
      await pages[0].getByRole('button', { name: /^Fish Name/ }).click();
      await pages[0].getByRole('button', { name: /^Call Fish for/ }).click();
      for (let j=0;j<6;j++) await pages[0].locator('.assignment-card select').nth(j).selectOption('A1');
      await pages[0].getByRole('button', { name: 'Review exact owners →' }).click();
      await pages[0].getByRole('button', { name: 'Submit exact owners →' }).click();
    }
    await expect(pages[0].locator('.result-panel')).toBeVisible();
    await pages[0].screenshot({ path: 'test-results/desktop-result.png', fullPage: true });
    await pages[5].screenshot({ path: 'test-results/mobile-result.png', fullPage: true });
    await pages[0].getByRole('button', { name: 'Play again →' }).click();
    await expect(pages[0].getByText('Set the table.')).toBeVisible();
  } finally { await Promise.all(contexts.map(context => context.close())); }
});
