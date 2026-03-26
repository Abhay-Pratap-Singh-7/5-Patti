import { Card, Rank, Suit, CARD_VALUES } from './types';
import { v4 as uuidv4 } from 'uuid';

export function createDeck(): Card[] {
  const deck: Card[] = [];
  const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
  const ranks: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

  for (const suit of suits) {
    for (const rank of ranks) {
      deck.push({
        id: uuidv4(),
        suit,
        rank,
        value: CARD_VALUES[rank],
      });
    }
  }

  // Add 3 Jokers
  for (let i = 0; i < 3; i++) {
    deck.push({
      id: uuidv4(),
      suit: 'joker',
      rank: 'Joker',
      value: CARD_VALUES['Joker'],
    });
  }

  return shuffle(deck);
}

export function shuffle<T>(array: T[]): T[] {
  const newArray = [...array];
  for (let i = newArray.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newArray[i], newArray[j]] = [newArray[j], newArray[i]];
  }
  return newArray;
}

export function calculateHandSum(hand: Card[]): number {
  return hand.reduce((sum, card) => sum + card.value, 0);
}

/**
 * Returns the path to the custom PNG image for a given card.
 * Placeholders are used here. You should place your PNGs in /public/cards/
 * naming them like 'hearts_A.png', 'spades_10.png', 'joker.png', etc.
 */
export function getCardImageUrl(card: Card): string {
  if (card.rank === 'Joker') {
    return `/cards/joker.png`;
  }
  return `/cards/${card.suit}_${card.rank}.png`;
}
