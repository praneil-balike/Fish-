import { test, expect } from '@playwright/test';
import { CARD_BY_ID, SEAT_IDS } from '../../src/shared/cards.js';

async function expectRouteDirection(pages, actor, target) {
  for (const page of pages) {
    const route = await page.locator('.ask-scene').last().evaluate((scene, seats) => {
    const path = scene.querySelector('.ask-outbound');
    const first = path.getPointAtLength(0), last = path.getPointAtLength(path.getTotalLength());
    const a = document.querySelector(`[data-seat-id="${seats.actor}"] .seat-banner`).getBoundingClientRect();
    const b = document.querySelector(`[data-seat-id="${seats.target}"] .seat-banner`).getBoundingClientRect();
    return { arrowDx:last.x - first.x, arrowDy:last.y - first.y, seatDx:b.x + b.width / 2 - a.x - a.width / 2, seatDy:b.y + b.height / 2 - a.y - a.height / 2 };
    }, { actor, target });
    const axis = Math.abs(route.seatDy) < 25 ? 'x' : 'y';
    expect(Math.sign(route[`arrowD${axis}`])).toBe(Math.sign(route[`seatD${axis}`]));
    expect(Math.abs(route[`arrowD${axis}`])).toBeGreaterThan(25);
  }
}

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
    for (const page of pages) await page.locator('.review-panel').getByRole('button', { name:/ready/ }).click();
    for (const page of pages) await expect(page.locator('.review-panel')).toHaveCount(0);
    const actorIndex = await (async () => { for (let i = 0; i < 6; i++) if (await pages[i].locator('.ask-panel').count()) return i; throw Error('No active asker'); })();
    const asker = pages[actorIndex];
    const opponents = SEAT_IDS.map((seatId, index) => ({ seatId, index })).filter(entry => entry.seatId[0] !== SEAT_IDS[actorIndex][0]);
    const represented = await asker.getByLabel('Choose a set in your hand').locator('option').evaluateAll(options => options.map(option => option.value));
    const hands = await Promise.all(pages.map(page => page.locator('.playing-card').evaluateAll(cards => cards.map(card => card.dataset.cardId))));
    const neighboringOpponent = opponents.find(opponent => opponent.seatId === SEAT_IDS[(actorIndex + 5) % 6]);
    const hit = [neighboringOpponent, ...opponents.filter(opponent => opponent !== neighboringOpponent)].flatMap(opponent => hands[opponent.index].map(cardId => ({ ...opponent, cardId })))
      .find(candidate => represented.includes(CARD_BY_ID[candidate.cardId].halfSuitId));
    expect(hit).toBeTruthy();
    await expect(asker.getByRole('button', { name:/as ask target/ })).toHaveCount(3);
    const otherTarget = opponents.find(opponent => opponent.seatId !== hit.seatId);
    await asker.locator(`[data-seat-id="${otherTarget.seatId}"] .seat-banner`).click();
    await expect(asker.getByLabel('Ask an opponent')).toHaveValue(otherTarget.seatId);
    await asker.locator(`[data-seat-id="${hit.seatId}"] .seat-banner`).click();
    await expect(asker.getByLabel('Ask an opponent')).toHaveValue(hit.seatId);
    await expect(asker.locator(`[data-seat-id="${hit.seatId}"] .seat-banner`)).toHaveAttribute('aria-pressed', 'true');
    await asker.getByLabel('Choose a set in your hand').selectOption(CARD_BY_ID[hit.cardId].halfSuitId);
    await asker.getByLabel('Which card?').selectOption(hit.cardId);
    await asker.locator('.ask-panel').getByRole('button', { name:/^Ask / }).click();
    await expect(pages[0].locator('.ask-scene.ask-yes')).toBeVisible();
    await expect(pages[0].locator(`[data-seat-id="${SEAT_IDS[actorIndex]}"] .card-back-mini`)).toHaveCount(10);
    await expect(pages[0].locator(`[data-seat-id="${hit.seatId}"] .card-back-mini`)).toHaveCount(8);
    await expect(pages[0].locator('.seat.asking')).toHaveCount(1);
    await expect(pages[0].locator('.seat.asked')).toHaveCount(1);
    await expect(pages[0].locator('.ask-return')).toHaveCount(1);
    await expectRouteDirection(pages, SEAT_IDS[actorIndex], hit.seatId);
    await pages[0].locator('.pool').screenshot({ path:'test-results/motion-ask-outbound.png' });
    await pages[0].waitForTimeout(1_900);
    await pages[0].screenshot({ path:'test-results/desktop-card-transfer.png', fullPage:true });
    await pages[5].screenshot({ path:'test-results/mobile-card-transfer.png', fullPage:true });
    await pages[4].screenshot({ path:'test-results/mobile-reduced-motion-transfer.png', fullPage:true });
    await pages[0].waitForTimeout(1_400);
    await pages[0].locator('.pool').screenshot({ path:'test-results/motion-card-arrival.png' });
    await expect(pages[0].locator('.ask-scene')).toHaveCount(0, { timeout:6_000 });

    const missTarget = hit.seatId === neighboringOpponent.seatId ? hit : neighboringOpponent;
    const miss = opponents.filter(opponent => opponent.seatId !== missTarget.seatId)
      .flatMap(opponent => hands[opponent.index].map(cardId => ({ cardId })))
      .find(candidate => candidate.cardId !== hit.cardId && represented.includes(CARD_BY_ID[candidate.cardId].halfSuitId) && !hands[missTarget.index].includes(candidate.cardId));
    expect(miss).toBeTruthy();
    await asker.locator(`[data-seat-id="${missTarget.seatId}"] .seat-banner`).click();
    await asker.getByLabel('Choose a set in your hand').selectOption(CARD_BY_ID[miss.cardId].halfSuitId);
    await asker.getByLabel('Which card?').selectOption(miss.cardId);
    await asker.locator('.ask-panel').getByRole('button', { name:/^Ask / }).click();
    await expect(pages[0].locator('.ask-scene.ask-no')).toBeVisible();
    await expectRouteDirection(pages, SEAT_IDS[actorIndex], missTarget.seatId);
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
