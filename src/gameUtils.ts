import { Card, Rank, Suit, CARD_VALUES } from './types';
import { v4 as uuidv4 } from 'uuid';

export function createDeck(isLakdi: boolean = false): Card[] {
  const deck: Card[] = [];
  const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
  const ranks: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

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

  if (!isLakdi) {
    // Add 3 Jokers for 5-patti
    for (let i = 0; i < 3; i++) {
      deck.push({
        id: uuidv4(),
        suit: 'joker',
        rank: 'Joker',
        value: CARD_VALUES['Joker'],
      });
    }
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

export const LAKDI_RANK_VALUES: Record<Rank, number> = {
  '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10,
  'J': 11, 'Q': 12, 'K': 13, 'A': 14, 'Joker': 0
};

export function getTrickWinnerIndex(trick: { playerId: string; card: Card }[]): number {
  if (trick.length === 0) return -1;
  
  const leadCard = trick[0].card;
  const leadSuit = leadCard.suit;
  
  let winnerIndex = 0;
  let bestValue = LAKDI_RANK_VALUES[leadCard.rank];
  let isTrumped = leadSuit === 'spades';

  for (let i = 1; i < trick.length; i++) {
    const currentCard = trick[i].card;
    const currentSuit = currentCard.suit;
    const currentValue = LAKDI_RANK_VALUES[currentCard.rank];

    if (currentSuit === 'spades') {
      if (!isTrumped || currentValue > bestValue) {
        isTrumped = true;
        bestValue = currentValue;
        winnerIndex = i;
      }
    } else if (!isTrumped && currentSuit === leadSuit) {
      if (currentValue > bestValue) {
        bestValue = currentValue;
        winnerIndex = i;
      }
    }
  }

  return winnerIndex;
}
