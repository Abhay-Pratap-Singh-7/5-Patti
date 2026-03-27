import { useState, useEffect, useMemo } from 'react';
import { io, Socket } from 'socket.io-client';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Trophy, 
  Users, 
  Play, 
  RotateCcw, 
  ArrowRight, 
  Hand, 
  Layers, 
  Info,
  CheckCircle2,
  XCircle
} from 'lucide-react';
import { GameState, Card, Player } from './types';
import { cn } from './lib/utils';
import { calculateHandSum, getCardImageUrl } from './gameUtils';

const socket: Socket = io();

export default function App() {
  const [playerName, setPlayerName] = useState('');
  const [roomId, setRoomId] = useState('');
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [isJoined, setIsJoined] = useState(false);

  useEffect(() => {
    socket.on('game_state', (state: GameState) => {
      setGameState(state);
      setError(null);
    });

    socket.on('error', (msg: string) => {
      setError(msg);
      setTimeout(() => setError(null), 3000);
    });

    return () => {
      socket.off('game_state');
      socket.off('error');
    };
  }, []);

  const handleJoin = () => {
    if (!playerName.trim()) return;
    socket.emit('join_game', { playerName, roomId });
    setIsJoined(true);
  };

  const handleStart = () => {
    if (!gameState) return;
    socket.emit('start_game', gameState.id);
  };

  const handleDraw = (source: 'deck' | 'discard') => {
    if (!gameState) return;
    socket.emit('draw_card', { roomId: gameState.id, source });
  };

  const handleDiscard = () => {
    if (!gameState || selectedCardIds.length === 0) return;
    socket.emit('discard_cards', { roomId: gameState.id, cardIds: selectedCardIds });
    setSelectedCardIds([]);
  };

  const handleShow = () => {
    if (!gameState) return;
    socket.emit('show_cards', gameState.id);
  };

  const handleNextRound = () => {
    if (!gameState) return;
    socket.emit('next_round', gameState.id);
  };

  const toggleCardSelection = (cardId: string) => {
    if (!gameState || gameState.turnPhase !== 'discard') return;
    const currentPlayer = gameState.players[gameState.currentTurnIndex];
    if (currentPlayer.id !== socket.id) return;

    setSelectedCardIds(prev => {
      if (prev.includes(cardId)) {
        return prev.filter(id => id !== cardId);
      }
      
      const card = currentPlayer.hand.find(c => c.id === cardId);
      if (!card) return prev;

      if (prev.length > 0) {
        const firstCard = currentPlayer.hand.find(c => c.id === prev[0]);
        if (firstCard && firstCard.rank !== card.rank) {
          return [cardId];
        }
      }
      
      return [...prev, cardId];
    });
  };

  const me = useMemo(() => {
    return gameState?.players.find(p => p.id === socket.id);
  }, [gameState]);

  const isMyTurn = useMemo(() => {
    if (!gameState) return false;
    return gameState.players[gameState.currentTurnIndex]?.id === socket.id;
  }, [gameState]);

  if (!isJoined) {
    return (
      <div className="h-screen flex items-center justify-center p-4 bg-[#020617] overflow-hidden">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md p-8 rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl"
        >
          <div className="flex flex-col items-center mb-8">
            <div className="w-16 h-16 bg-blue-600 rounded-2xl flex items-center justify-center mb-4 shadow-lg shadow-blue-900/20">
              <Layers className="text-white w-8 h-8" />
            </div>
            <h1 className="text-4xl font-display font-bold text-white mb-2">5 Patti</h1>
            <p className="text-slate-400 text-center">Multiplayer Strategic Card Game</p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-slate-500 mb-1.5 ml-1">Your Name</label>
              <input 
                type="text" 
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Enter your name"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all"
              />
            </div>
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-slate-500 mb-1.5 ml-1">Room ID (Optional)</label>
              <input 
                type="text" 
                value={roomId}
                onChange={(e) => setRoomId(e.target.value.toUpperCase())}
                placeholder="Leave blank for new room"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all"
              />
            </div>
            <button 
              onClick={handleJoin}
              disabled={!playerName.trim()}
              className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-4 rounded-xl transition-all shadow-lg shadow-blue-900/20 flex items-center justify-center gap-2"
            >
              <Play className="w-5 h-5" />
              Join Game
            </button>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-800">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-2">
              <Info className="w-3 h-3" /> Quick Rules
            </h3>
            <ul className="text-sm text-slate-400 space-y-2">
              <li className="flex items-start gap-2">
                <span className="text-blue-500 font-bold">•</span>
                Goal: Minimize your hand sum.
              </li>
              <li className="flex items-start gap-2">
                <span className="text-blue-500 font-bold">•</span>
                Joker = -1, Ace = 1, 5 = 0.
              </li>
              <li className="flex items-start gap-2">
                <span className="text-blue-500 font-bold">•</span>
                Draw 1, Discard 1 or more of same rank.
              </li>
            </ul>
          </div>
        </motion.div>
      </div>
    );
  }

  if (!gameState) return null;

  if (gameState.status === 'waiting') {
    return (
      <div className="h-screen flex items-center justify-center p-4 bg-[#020617] overflow-hidden">
        <div className="w-full max-w-2xl">
          <div className="flex justify-between items-end mb-8">
            <div>
              <h2 className="text-sm font-mono uppercase tracking-widest text-blue-500 mb-1">Room Code</h2>
              <p className="text-4xl font-display font-bold text-white">{gameState.id}</p>
            </div>
            <div className="text-right">
              <p className="text-sm font-mono text-slate-500 uppercase tracking-widest mb-1">Players</p>
              <p className="text-2xl font-bold text-white">{gameState.players.length} / 8</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
            {gameState.players.map((player, idx) => (
              <motion.div 
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                key={player.id}
                className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex items-center gap-4"
              >
                <div className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center text-blue-400 font-bold">
                  {idx + 1}
                </div>
                <div className="flex-1">
                  <p className="text-white font-medium">{player.name} {player.id === socket.id && "(You)"}</p>
                  <p className="text-xs text-slate-500 uppercase tracking-tighter">Ready to play</p>
                </div>
                <CheckCircle2 className="text-emerald-500 w-5 h-5" />
              </motion.div>
            ))}
          </div>

          <button 
            onClick={handleStart}
            disabled={gameState.players.length < 2}
            className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-4 rounded-xl transition-all shadow-lg shadow-emerald-900/20 flex items-center justify-center gap-2"
          >
            <Play className="w-5 h-5" />
            Start Match (10 Rounds)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen bg-[#020617] flex flex-col overflow-hidden">
      <header className="p-1.5 border-b border-slate-800 flex justify-between items-center bg-slate-900/50 backdrop-blur-md sticky top-0 z-50 shrink-0">
        <div className="flex items-center gap-2">
          <div className="bg-blue-600 p-1.5 rounded-lg">
            <Layers className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="font-display font-bold text-base leading-tight">5 Patti</h1>
            <p className="text-[8px] font-mono text-slate-500 uppercase tracking-widest">Round {gameState.roundNumber}</p>
          </div>
        </div>

        <div className="hidden md:flex items-center gap-4">
          <div className="text-center">
            <p className="text-[8px] font-mono text-slate-500 uppercase tracking-widest">Room</p>
            <p className="text-xs font-bold text-white">{gameState.id}</p>
          </div>
          <div className="h-6 w-px bg-slate-800" />
          <div className="text-center">
            <p className="text-[8px] font-mono text-slate-500 uppercase tracking-widest">Turn</p>
            <p className="text-xs font-bold text-blue-400">{gameState.players[gameState.currentTurnIndex].name}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="bg-slate-800 px-2 py-0.5 rounded-full flex items-center gap-1.5">
            <Users className="w-3 h-3 text-slate-400" />
            <span className="text-[10px] font-bold">{gameState.players.length}</span>
          </div>
        </div>
      </header>

      <main className="flex-1 relative overflow-hidden flex flex-col p-2 items-center justify-center min-h-0">
        <AnimatePresence>
          {error && (
            <motion.div 
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="absolute top-4 left-1/2 -translate-x-1/2 z-[100] bg-red-500 text-white px-6 py-3 rounded-full shadow-xl flex items-center gap-2 font-bold"
            >
              <XCircle className="w-5 h-5" />
              {error}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Action Log & Instructions */}
        <div className="absolute top-4 right-4 w-80 z-10 space-y-3 hidden lg:block">
          <div className="bg-slate-900/80 backdrop-blur border border-slate-800 p-3 rounded-xl shadow-lg">
            <p className="text-[10px] font-mono text-slate-500 uppercase tracking-widest mb-1">Last Action</p>
            <p className="text-sm text-slate-200">{gameState.lastAction}</p>
          </div>

          {/* Current Turn Instruction */}
          <motion.div 
            initial={{ x: 20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            key={gameState.currentTurnIndex + gameState.turnPhase}
            className={cn(
              "p-4 rounded-xl border shadow-xl flex items-center gap-3",
              isMyTurn ? "bg-blue-600 border-blue-400 text-white" : "bg-slate-800 border-slate-700 text-slate-300"
            )}
          >
            <div className={cn(
              "w-10 h-10 rounded-full flex items-center justify-center font-bold",
              isMyTurn ? "bg-white text-blue-600" : "bg-slate-700 text-slate-400"
            )}>
              {isMyTurn ? <Play className="w-5 h-5 fill-current" /> : <Users className="w-5 h-5" />}
            </div>
            <div>
              <p className="text-xs font-mono uppercase tracking-widest opacity-70">
                {isMyTurn ? "Your Turn" : `${gameState.players[gameState.currentTurnIndex].name}'s Turn`}
              </p>
              <p className="text-lg font-bold">
                {isMyTurn 
                  ? (gameState.turnPhase === 'draw' ? "Pick a card" : "Discard card(s)") 
                  : (gameState.turnPhase === 'draw' ? "Picking a card..." : "Discarding...")
                }
              </p>
            </div>
          </motion.div>
        </div>

        {/* The Table */}
        <div className="relative w-full max-w-3xl aspect-[21/9] lg:aspect-[16/9] max-h-[50vh] bg-[#065f46] rounded-[80px] border-[8px] border-[#2d2d2d] shadow-[inset_0_0_60px_rgba(0,0,0,0.6),0_15px_30px_rgba(0,0,0,0.5)] flex items-center justify-center">
          
          {/* Players around the table */}
          {gameState.players.map((player, idx) => {
            const myIndex = gameState.players.findIndex(p => p.id === socket.id);
            const totalPlayers = gameState.players.length;
            // Relative index so "Me" is always at the bottom (angle PI/2)
            const relativeIdx = (idx - myIndex + totalPlayers) % totalPlayers;
            
            // Map relative index to angles
            // 0 -> Bottom (PI/2)
            // Then distribute others around
            const angle = Math.PI / 2 + (relativeIdx * (2 * Math.PI / totalPlayers));
            
            const rx = 44; // horizontal radius %
            const ry = 38; // vertical radius %
            const x = 50 + rx * Math.cos(angle);
            const y = 50 + ry * Math.sin(angle);

            const isCurrent = gameState.currentTurnIndex === idx;
            const isMe = player.id === socket.id;

            return (
              <div 
                key={player.id}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-3"
                style={{ left: `${x}%`, top: `${y}%` }}
              >
                {/* Player Info Pill */}
                <div className={cn(
                  "px-2 py-1 rounded-full border transition-all flex items-center gap-1.5 z-20",
                  isCurrent ? "bg-blue-600 border-blue-400 scale-105 shadow-md shadow-blue-500/50" : "bg-slate-900/90 border-slate-700"
                )}>
                  <div className="w-4 h-4 rounded-full bg-slate-800 flex items-center justify-center text-[8px] font-bold">
                    {idx + 1}
                  </div>
                  <span className="text-[10px] font-bold whitespace-nowrap">
                    {player.name} {isMe && "(You)"}
                  </span>
                  <div className="h-3 w-px bg-white/20" />
                  <span className="text-[10px] font-mono">{player.score} pts</span>
                </div>

                {/* Hand Visualization */}
                <div className="flex -space-x-4 h-12 items-center">
                  {player.hand.map((card, i) => (
                    <motion.div 
                      key={card.id} 
                      initial={{ scale: 0, rotate: -20 }}
                      animate={{ scale: 1, rotate: (i - (player.hand.length - 1) / 2) * 10 }}
                      className={cn(
                        "w-8 h-11 rounded shadow-lg overflow-hidden flex items-center justify-center transition-all",
                        isMe ? "bg-white" : "bg-blue-900 border border-blue-400/50"
                      )}
                    >
                      {isMe ? (
                        <CardView card={card} />
                      ) : (
                        <Layers className="w-3 h-3 text-blue-400/30" />
                      )}
                    </motion.div>
                  ))}
                </div>
              </div>
            );
          })}

          {/* Center Piles */}
          <div className="flex items-center gap-8 md:gap-12 z-10">
            {/* Draw Pile */}
            <div className="flex flex-col items-center gap-1">
              <button 
                onClick={() => handleDraw('deck')}
                disabled={!isMyTurn || gameState.turnPhase !== 'draw' || gameState.status !== 'playing'}
                className={cn(
                  "w-16 h-24 md:w-20 md:h-28 rounded-lg transition-all relative group",
                  isMyTurn && gameState.turnPhase === 'draw' && "cursor-pointer hover:scale-105",
                  "disabled:opacity-80 disabled:cursor-not-allowed"
                )}
              >
                {/* Stack effect */}
                <div className="absolute inset-0 translate-x-1 translate-y-1 bg-blue-950 rounded-lg border border-blue-900/50" />
                <div className="absolute inset-0 translate-x-0.5 translate-y-0.5 bg-blue-950 rounded-lg border border-blue-900/50" />
                <div className={cn(
                  "relative w-full h-full rounded-lg border-2 border-blue-400 bg-blue-900 flex items-center justify-center shadow-xl",
                  isMyTurn && gameState.turnPhase === 'draw' && "border-blue-300 ring-4 ring-blue-500/30"
                )}>
                  <Layers className="text-blue-300/30 w-6 h-6" />
                </div>
              </button>
              <span className="text-[8px] font-mono text-white/60 uppercase tracking-widest bg-black/30 px-1.5 py-0.5 rounded">{gameState.deck.length} Cards</span>
            </div>

            {/* Discard Pile */}
            <div className="flex flex-col items-center gap-1">
              <button 
                onClick={() => handleDraw('discard')}
                disabled={!isMyTurn || gameState.turnPhase !== 'draw' || gameState.status !== 'playing' || gameState.discardPile.length === 0}
                className={cn(
                  "w-16 h-24 md:w-20 md:h-28 rounded-lg transition-all relative",
                  isMyTurn && gameState.turnPhase === 'draw' && gameState.discardPile.length > 0 && "cursor-pointer hover:scale-105",
                  "disabled:opacity-80 disabled:cursor-not-allowed"
                )}
              >
                {gameState.discardPile.length > 0 ? (
                  <div className={cn(
                    "w-full h-full rounded-lg overflow-hidden shadow-xl",
                    isMyTurn && gameState.turnPhase === 'draw' && "ring-4 ring-blue-500/30"
                  )}>
                    <CardView card={gameState.discardPile[gameState.discardPile.length - 1]} />
                  </div>
                ) : (
                  <div className="w-full h-full rounded-lg border-2 border-dashed border-white/10 flex items-center justify-center">
                    <span className="text-white/10 text-[8px] font-mono uppercase tracking-widest">Empty</span>
                  </div>
                )}
              </button>
              <span className="text-[8px] font-mono text-white/60 uppercase tracking-widest bg-black/30 px-1.5 py-0.5 rounded">Discard</span>
            </div>
          </div>
        </div>
      </main>

      <footer className="p-1.5 bg-slate-900 border-t border-slate-800 shrink-0">
        <div className="max-w-4xl mx-auto flex flex-col md:flex-row items-center gap-2">
          <div className="text-center md:text-left shrink-0">
            <p className="text-[8px] font-mono text-slate-500 uppercase tracking-widest mb-0">Sum</p>
            <p className="text-xl font-display font-bold text-white leading-none">
              {me ? calculateHandSum(me.hand) : 0}
            </p>
          </div>

          <div className="flex-1 flex justify-center gap-1 overflow-x-auto no-scrollbar py-0.5">
            {me?.hand.map((card) => (
              <motion.div
                key={card.id}
                layoutId={card.id}
                onClick={() => toggleCardSelection(card.id)}
                className={cn(
                  "relative w-12 h-16 md:w-14 md:h-20 transition-all duration-200 cursor-pointer shrink-0",
                  selectedCardIds.includes(card.id) && "-translate-y-3 ring-2 ring-blue-500 rounded-sm shadow-[0_0_10px_rgba(59,130,246,0.5)]"
                )}
              >
                <CardView card={card} />
              </motion.div>
            ))}
          </div>

          <div className="flex gap-1.5 shrink-0">
            <button 
              onClick={handleDiscard}
              disabled={!isMyTurn || gameState.turnPhase !== 'discard' || selectedCardIds.length === 0}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-md transition-all flex items-center justify-center gap-1.5 text-[10px]"
            >
              <ArrowRight className="w-3 h-3" />
              Discard ({selectedCardIds.length})
            </button>
            <button 
              onClick={handleShow}
              disabled={!isMyTurn || gameState.turnsCompletedInRound < gameState.players.length * 2}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-md transition-all flex items-center justify-center gap-1.5 text-[10px]"
            >
              <Trophy className="w-3 h-3" />
              Show
            </button>
          </div>
        </div>
      </footer>

      <AnimatePresence>
        {(gameState.status === 'round_end' || gameState.status === 'game_end') && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="fixed inset-0 z-[200] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-2xl max-h-[90vh] flex flex-col"
            >
              <div className="text-center mb-4 shrink-0">
                <h2 className="text-2xl font-display font-bold text-white mb-1">
                  {gameState.status === 'game_end' ? "Match Results" : `Round ${gameState.roundNumber} Results`}
                </h2>
                <p className="text-xs text-slate-400">{gameState.lastAction}</p>
              </div>

              <div className="space-y-2 mb-4 overflow-y-auto no-scrollbar flex-1">
                {gameState.players.sort((a, b) => a.score - b.score).map((player, idx) => (
                  <div key={player.id} className="bg-slate-950 border border-slate-800 p-2 rounded-xl flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-slate-900 flex items-center justify-center font-bold text-blue-400 text-sm">
                      {idx + 1}
                    </div>
                    <div className="flex-1">
                      <p className="text-sm text-white font-bold leading-tight">{player.name} {player.id === socket.id && "(You)"}</p>
                      <div className="flex gap-1 mt-0.5">
                        {player.hand.map(c => (
                          <span key={c.id} className="text-[8px] font-mono bg-slate-800 px-1 py-0.5 rounded text-slate-400">
                            {c.rank}{getSuitSymbol(c.suit)}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-[8px] font-mono text-slate-500 uppercase">Total Score</p>
                      <p className="text-lg font-bold text-white leading-tight">{player.score}</p>
                      <p className="text-[8px] text-slate-500">Round: {player.roundScores[player.roundScores.length - 1]}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="shrink-0">
                {gameState.status === 'game_end' ? (
                  <button 
                    onClick={() => window.location.reload()}
                    className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 rounded-xl transition-all flex items-center justify-center gap-2 text-sm"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Play Again
                  </button>
                ) : (
                  <button 
                    onClick={handleNextRound}
                    className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded-xl transition-all flex items-center justify-center gap-2 text-sm"
                  >
                    Next Round
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function CardView({ card, faceDown }: { card: Card; faceDown?: boolean }) {
  const imageUrl = getCardImageUrl(card);
  const [imgError, setImgError] = useState(false);

  if (faceDown) {
    return (
      <div className="card-back">
        <div className="w-6 h-6 md:w-8 md:h-8 rounded-full border border-blue-300/30 flex items-center justify-center">
          <Layers className="text-blue-300/30 w-3 h-3 md:w-4 md:h-4" />
        </div>
      </div>
    );
  }

  if (imgError) {
    const symbol = getSuitSymbol(card.suit);
    return (
      <div className="w-full h-full flex flex-col items-center justify-between p-1 bg-white rounded-sm text-slate-900 shadow-sm">
        <div className="w-full flex justify-start">
          <span className="text-[10px] font-bold leading-none">{card.rank}</span>
        </div>
        <div className="text-sm">{symbol}</div>
        <div className="w-full flex justify-end rotate-180">
          <span className="text-[10px] font-bold leading-none">{card.rank}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full">
      <img 
        src={imageUrl} 
        alt={`${card.rank} of ${card.suit}`}
        className="w-full h-full object-contain"
        onError={() => setImgError(true)}
        referrerPolicy="no-referrer"
      />
    </div>
  );
}

function getSuitSymbol(suit: string) {
  switch (suit) {
    case 'hearts': return '♥';
    case 'diamonds': return '♦';
    case 'clubs': return '♣';
    case 'spades': return '♠';
    case 'joker': return '🃏';
    default: return '';
  }
}
