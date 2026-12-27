import { CARD_BY_ID } from '../../shared/cards.js';

export function retentionProbability(requestsElapsed, halfLife) {
  return halfLife === Infinity ? 1 : 2 ** (-requestsElapsed / halfLife);
}

// A record faces one conditional survival check per *new request*. Multiplying
// these checks across n requests gives exactly 2^(-n / halfLife); it is never
// rerolled against its total age. Removed records cannot reappear on their own.
export function createBotMemory(config, random) {
  let requestCount = 0;
  let records = [];
  const recall = () => records.map(record => ({ ...record }));
  function observe(event, view) {
    if (event?.type === 'resolve') {
      records = records.filter(record => CARD_BY_ID[record.cardId]?.halfSuitId !== event.halfSuitId);
      return;
    }
    if (event?.type !== 'ask' || !CARD_BY_ID[event.cardId]) return;
    requestCount++;
    records = records.filter(record => {
      const effectiveHalfLife = config.memoryHalfLife * record.retentionFactor * (1 + (record.reinforcements - 1) * config.memoryReinforcement);
      return random() < retentionProbability(1, effectiveHalfLife);
    });
    const me = view?.viewerSeatId;
    const direct = me && (event.actor === me || event.target === me);
    const relevant = view?.hand?.some(id => CARD_BY_ID[id]?.halfSuitId === CARD_BY_ID[event.cardId].halfSuitId);
    const attention = Math.min(1, config.observationProbability * (direct ? config.directInvolvementRetention : 1) * (relevant ? config.relevantSetRetention : 1));
    if (random() >= attention) return;
    const key = `${event.actor}:${event.target}:${event.cardId}:${event.success}`;
    const existing = records.find(record => record.key === key);
    if (existing) {
      existing.reinforcements = Math.min(8, existing.reinforcements + 1);
      existing.observedAtRequest = requestCount;
      return;
    }
    records.push({ key, actor: event.actor, target: event.target, cardId: event.cardId, success: !!event.success,
      observedAtRequest: requestCount, reinforcements: 1,
      retentionFactor: (event.success ? config.successfulTransferRetention : config.failedRequestRetention) * (direct ? config.directInvolvementRetention : 1) * (relevant ? config.relevantSetRetention : 1) });
    if (records.length > config.maxMemoryRecords) records.splice(0, records.length - config.maxMemoryRecords);
  }
  return { observe, recall, requestCount: () => requestCount };
}
