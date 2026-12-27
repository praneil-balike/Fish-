import { randomBytes } from 'node:crypto';
import { normalizeBotOptions } from '../../shared/bot-options.js';

// Every preset and Custom selection feeds the same memory, belief, strategy,
// and timing pipeline. Keep balancing parameters here so difficulty stays auditable.
const preset = (memoryHalfLife, observationProbability, deductionIterations, randomMoveProbability, declarationAwareness, delayRangeMs, extra = {}) => Object.freeze({
  memoryHalfLife, observationProbability, deductionIterations,
  randomMoveProbability, declarationAwareness, delayRangeMs,
  relevantSetRetention: 1.25, successfulTransferRetention: 1.4, failedRequestRetention: 0.85,
  directInvolvementRetention: 1.3, memoryReinforcement: 0.2,
  maxMemoryRecords: 200,
  handSizeReasoningStrength: 0.4, probabilityNoise: 0.2, temperature: 1,
  requestWeights: Object.freeze({ success: 1, setProgress: 0.5, information: 0.35, turnControl: 0.3, disclosure: -0.25, urgency: 0.4 }),
  fishConfidenceThreshold: 0.78, noFishConfidenceThreshold: 0.86, riskTolerance: 0.3,
  ...extra
});

export const BOT_PRESETS = Object.freeze({
  Beginner: preset(3, 0.65, 0, 0.40, 0.45, [4000, 9000], { temperature: 1.6, probabilityNoise: 0.5, handSizeReasoningStrength:0.1, fishConfidenceThreshold:0.62, noFishConfidenceThreshold:0.70, riskTolerance:0.5 }),
  Casual: preset(6, 0.80, 1, 0.20, 0.65, [3000, 7000], { temperature: 1.3, probabilityNoise: 0.35, handSizeReasoningStrength:0.25, fishConfidenceThreshold:0.70, noFishConfidenceThreshold:0.78, riskTolerance:0.4 }),
  Normal: preset(12, 0.92, 2, 0.08, 0.85, [2000, 5000]),
  Hard: preset(28, 0.98, 4, 0.02, 0.95, [1000, 4000], { probabilityNoise: 0.1, temperature:0.8, handSizeReasoningStrength:0.75, fishConfidenceThreshold:0.82, noFishConfidenceThreshold:0.90, riskTolerance:0.2, requestWeights:Object.freeze({ success:1.3, setProgress:0.55, information:0.3, turnControl:0.45, disclosure:-0.25, urgency:0.4 }) }),
  Expert: preset(Infinity, 1, 12, 0, 1, [500, 2000], { probabilityNoise: 0, temperature: 0.55, handSizeReasoningStrength:1, fishConfidenceThreshold:0.93, noFishConfidenceThreshold:0.97, riskTolerance:0.1 })
});

export const DEFAULT_BOT_DIFFICULTY = 'Normal';
export function botConfig(difficulty = DEFAULT_BOT_DIFFICULTY, sliders = null) {
  const selected = normalizeBotOptions(difficulty, sliders);
  if (selected.difficulty !== 'Custom') return BOT_PRESETS[selected.difficulty];
  const values = selected.sliders;
  const scale = key => values[key] / 100;
  const memory = scale('memory'), deduction = scale('deduction'), intuition = scale('intuition');
  const judgment = scale('judgment'), awareness = scale('awareness'), risk = scale('risk'), speed = scale('speed');
  const base = BOT_PRESETS.Normal;
  const minimumDelay = Math.round(4000 - 3500 * speed), maximumDelay = Math.round(9000 - 7000 * speed);
  return Object.freeze({ ...base,
    memoryHalfLife:memory === 1 ? Infinity : Math.round(2 + 48 * memory ** 2),
    observationProbability:0.55 + 0.45 * memory,
    deductionIterations:Math.round(12 * deduction),
    handSizeReasoningStrength:0.1 + 0.9 * intuition,
    probabilityNoise:0.5 * (1 - intuition),
    randomMoveProbability:0.4 * (1 - judgment),
    temperature:1.8 - 1.3 * judgment,
    requestWeights:Object.freeze(Object.fromEntries(Object.entries(base.requestWeights).map(([key, weight]) => [key, weight * (0.4 + 1.2 * judgment)]))),
    declarationAwareness:0.4 + 0.6 * awareness,
    fishConfidenceThreshold:0.62 + 0.31 * judgment,
    noFishConfidenceThreshold:0.70 + 0.27 * judgment,
    riskTolerance:0.05 + 0.9 * risk,
    delayRangeMs:Object.freeze([minimumDelay, Math.max(minimumDelay, maximumDelay)])
  });
}

// A small independent RNG per bot keeps tests repeatable without a production
// RNG seed or hidden deck order entering the bot's decision input.
export function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}
export const newBotRandom = () => seededRandom(randomBytes(4).readUInt32BE(0));
