export const BOT_DIFFICULTIES = Object.freeze(['Beginner', 'Casual', 'Normal', 'Hard', 'Expert', 'Custom']);
export const BOT_SLIDER_KEYS = Object.freeze(['memory', 'deduction', 'intuition', 'judgment', 'awareness', 'risk', 'speed']);
export const DEFAULT_BOT_SLIDERS = Object.freeze(Object.fromEntries(BOT_SLIDER_KEYS.map(key => [key, 50])));
export const BOT_FISH_NAMES = Object.freeze({ A1:'Finley', B1:'Bubbles', A2:'Coral', B2:'Marlin', A3:'Pebble', B3:'Splash' });

export function normalizeBotOptions(difficulty = 'Normal', sliders = null) {
  if (!BOT_DIFFICULTIES.includes(difficulty)) throw new Error('Choose a valid bot difficulty.');
  if (difficulty !== 'Custom') return { difficulty, sliders:null };
  const values = sliders == null ? DEFAULT_BOT_SLIDERS : sliders;
  if (!values || typeof values !== 'object' || Array.isArray(values)
    || Object.keys(values).some(key => !BOT_SLIDER_KEYS.includes(key))
    || BOT_SLIDER_KEYS.some(key => !Number.isInteger(values[key]) || values[key] < 0 || values[key] > 100)) {
    throw new Error('Custom bot settings must have seven whole-number sliders from 0 to 100.');
  }
  return { difficulty, sliders:Object.fromEntries(BOT_SLIDER_KEYS.map(key => [key, values[key]])) };
}
