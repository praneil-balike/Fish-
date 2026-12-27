import { test, expect } from '@playwright/test';
import { CARD_BY_ID, SEAT_IDS } from '../../src/shared/cards.js';

test('shows every card stack and makes successful and failed asks legible', async ({ browser }) => {
  test.setTimeout(60_000);
  const contexts = [], pages = [];
  try {
    for (let i = 0; i < 6; i++) {
      const context = await browser.newContext({ viewport:i >= 4 ? { width:390, height:844 } : { width:1280, height:900 }, reducedMotion:i === 4 ? 'reduce' : 'no-preference' });
      contexts.push(context); pages.push(await context.newPage());
    }
    await pages[0].goto('/');
    await pages[0].getByPlaceholder('What should we call you?').fill('Captain');
    await pages[0].getByRole('button', { name:/Create a room/ }).click();
    await expect(pages[0].getByText('Set the table.')).toBeVisible();
    const invite = pages[0].url();
    for (let i = 1; i < 6; i++) {
      await pages[i].goto(invite);
      await pages[i].getByPlaceholder('e.g. Maya').fill(`Player ${i}`);
      await pages[i].getByLabel('Team seat').selectOption(SEAT_IDS[i]);
      await pages[i].getByRole('button', { name:'Take this seat →' }).click();
    }
    await pages[0].getByRole('button', { name:'Deal the cards →' }).click();
    for (const page of pages) await expect(page.locator('.card-back-mini')).toHaveCount(54);
    const actorIndex = await (async () => { for (let i = 0; i < 6; i++) if (await pages[i].locator('.ask-panel').count()) return i; throw Error('No active asker'); })();
    const asker = pages[actorIndex];
    const opponents = SEAT_IDS.map((seatId, index) => ({ seatId, index })).filter(entry => entry.seatId[0] !== SEAT_IDS[actorIndex][0]);
    const represented = await asker.getByLabel('Choose a set in your hand').locator('option').evaluateAll(options => options.map(option => option.value));
    const hands = await Promise.all(pages.map(page => page.locator('.playing-card').evaluateAll(cards => cards.map(card => card.dataset.cardId))));
    const hit = opponents.flatMap(opponent => hands[opponent.index].map(cardId => ({ ...opponent, cardId })))
      .find(candidate => represented.includes(CARD_BY_ID[candidate.cardId].halfSuitId));
    expect(hit).toBeTruthy();
    await asker.getByLabel('Ask an opponent').selectOption(hit.seatId);
    await asker.getByLabel('Choose a set in your hand').selectOption(CARD_BY_ID[hit.cardId].halfSuitId);
    await asker.getByLabel('Which card?').selectOption(hit.cardId);
    await asker.locator('.ask-panel').getByRole('button', { name:/^Ask / }).click();
    await expect(pages[0].locator('.ask-scene.ask-yes')).toBeVisible();
    await expect(pages[0].locator(`[data-seat-id="${SEAT_IDS[actorIndex]}"] .card-back-mini`)).toHaveCount(10);
    await expect(pages[0].locator(`[data-seat-id="${hit.seatId}"] .card-back-mini`)).toHaveCount(8);
    await expect(pages[0].locator('.seat.asking')).toHaveCount(1);
    await expect(pages[0].locator('.seat.asked')).toHaveCount(1);
    await expect(pages[0].locator('.ask-return')).toHaveCount(1);
    await pages[0].locator('.pool').screenshot({ path:'test-results/motion-ask-outbound.png' });
    await pages[0].waitForTimeout(1_900);
    await pages[0].screenshot({ path:'test-results/desktop-card-transfer.png', fullPage:true });
    await pages[5].screenshot({ path:'test-results/mobile-card-transfer.png', fullPage:true });
    await pages[4].screenshot({ path:'test-results/mobile-reduced-motion-transfer.png', fullPage:true });
    await pages[0].waitForTimeout(1_400);
    await pages[0].locator('.pool').screenshot({ path:'test-results/motion-card-arrival.png' });
    await expect(pages[0].locator('.ask-scene')).toHaveCount(0, { timeout:6_000 });

    const miss = opponents.filter(opponent => opponent.seatId !== hit.seatId)
      .flatMap(opponent => hands[opponent.index].map(cardId => ({ cardId })))
      .find(candidate => represented.includes(CARD_BY_ID[candidate.cardId].halfSuitId));
    expect(miss).toBeTruthy();
    await asker.getByLabel('Ask an opponent').selectOption(hit.seatId);
    await asker.getByLabel('Choose a set in your hand').selectOption(CARD_BY_ID[miss.cardId].halfSuitId);
    await asker.getByLabel('Which card?').selectOption(miss.cardId);
    await asker.locator('.ask-panel').getByRole('button', { name:/^Ask / }).click();
    await expect(pages[0].locator('.ask-scene.ask-no')).toBeVisible();
    const missedAt = Date.now();
    const missedSerial = await pages[0].locator('.ask-scene.ask-no').getAttribute('data-ask-serial');
    await pages[0].waitForTimeout(1_000);
    await expect(pages[0].locator('.ask-miss-mark')).toHaveCSS('opacity', '1');
    await pages[0].screenshot({ path:'test-results/desktop-failed-ask.png', fullPage:true });
    await pages[4].screenshot({ path:'test-results/mobile-reduced-motion-failed-ask.png', fullPage:true });
    await pages[0].waitForTimeout(Math.max(0, 3_000 - (Date.now() - missedAt)));
    await expect(pages[0].locator(`[data-ask-serial="${missedSerial}"]`)).toBeVisible();
    await expect(pages[hit.index].locator('.ask-panel')).toBeVisible();
    await pages[hit.index].locator('.ask-panel').getByRole('button', { name:/^Ask / }).click();
    await expect(pages[0].locator(`[data-ask-serial="${missedSerial}"]`)).toBeVisible();
    await expect(pages[0].locator(`[data-ask-serial="${missedSerial}"]`)).toHaveCount(0, { timeout:6_000 });
  } finally { await Promise.all(contexts.map(context => context.close())); }
});
