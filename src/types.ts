export type Suit = 'hearts' | 'diamonds' | 'clubs' | 'spades' | 'joker';
export type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'Joker';

export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
  value: number;
}

export interface Player {
  id: string;
  name: string;
  hand: Card[];
  score: number;
  roundScores: number[];
  isReady: boolean;
  tricksWon: number;
  currentCall: number;
}

export interface GameState {
  id: string;
  players: Player[];
  deck: Card[];
  discardPile: Card[];
  currentTurnIndex: number;
  roundNumber: number;
  totalRounds: number;
  status: 'waiting' | 'playing' | 'round_end' | 'game_end';
  turnPhase: 'draw' | 'discard';
  turnsCompletedInRound: number;
  showCallerId: string | null;
  lastAction: string;
  pendingDiscard: Card[];
  gameType: '5patti' | 'lakdi';
  roundStatus: 'bidding' | 'playing' | 'round_end' | 'game_end';
  currentTrick: { playerId: string; card: Card }[];
  trickLeaderIndex: number;
  lastTrickWinnerId: string | null;
}

export const CARD_VALUES: Record<Rank, number> = {
  'Joker': -1,
  'A': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 0,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  'J': 11,
  'Q': 12,
  'K': 13,
};
