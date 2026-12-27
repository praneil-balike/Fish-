const suits = [['S', '♠', 'Spades'], ['H', '♥', 'Hearts'], ['D', '♦', 'Diamonds'], ['C', '♣', 'Clubs']];
const low = ['2', '3', '4', '5', '6', '7'];
const high = ['9', '10', 'J', 'Q', 'K', 'A'];
const sets = [];
for (const [suit, symbol, name] of suits) {
  for (const [part, ranks] of [['LOW', low], ['HIGH', high]]) {
    sets.push(Object.freeze({ id: `${suit}_${part}`, name: `${part === 'LOW' ? 'Low' : 'High'} ${name}`, short: `${part === 'LOW' ? 'Low' : 'High'} ${symbol}`, cards: Object.freeze(ranks.map(rank => `${suit}:${rank}`)) }));
  }
}
sets.push(Object.freeze({ id: 'SPECIAL', name: 'Eights & Jokers', short: '8s + Jokers', cards: Object.freeze([...suits.map(([s]) => `${s}:8`), 'JOKER:RED', 'JOKER:BLACK']) }));
export const HALF_SUITS = Object.freeze(sets);
export const CARDS = Object.freeze(sets.flatMap(set => set.cards.map(id => Object.freeze({ id, halfSuitId: set.id, label: id.startsWith('JOKER') ? `${id.endsWith('RED') ? 'Red' : 'Black'} Joker` : `${id.split(':')[1]}${suits.find(([s]) => s === id[0])[1]}`, red: id.startsWith('H:') || id.startsWith('D:') || id === 'JOKER:RED' }))));
export const CARD_BY_ID = Object.freeze(Object.fromEntries(CARDS.map(card => [card.id, card])));
export const SET_BY_ID = Object.freeze(Object.fromEntries(HALF_SUITS.map(set => [set.id, set])));
export const SEAT_IDS = Object.freeze(['A1', 'B1', 'A2', 'B2', 'A3', 'B3']);
export const otherTeam = team => team === 'A' ? 'B' : 'A';
