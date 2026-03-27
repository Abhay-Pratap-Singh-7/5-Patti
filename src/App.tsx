import { useState, useEffect, useMemo } from 'react';
import { io, Socket } from 'socket.io-client';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Trophy, 
  Users, 
  Play, 
  RotateCcw, 
  ArrowRight, 
  Layers, 
  Info,
  CheckCircle2,
  XCircle
} from 'lucide-react';
import { GameState, Card } from './types';
import { cn } from './lib/utils';
import { calculateHandSum, getCardImageUrl, LAKDI_RANK_VALUES } from './gameUtils';

const socket: Socket = io();

export default function App() {
  const [playerName, setPlayerName] = useState('');
  const [roomId, setRoomId] = useState('');
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [isJoined, setIsJoined] = useState(false);
  const [selectedGameType, setSelectedGameType] = useState<'5patti' | 'lakdi'>('5patti');
  const [handShakeKey, setHandShakeKey] = useState(0);
  const [pilesShakeKey, setPilesShakeKey] = useState(0);
  const [localBid, setLocalBid] = useState(2);

  const shakeAnimation = {
    x: [0, -20, 20, -20, 20, -20, 20, 0],
    transition: { duration: 0.5 }
  };

  const jiggleAnimation = {
    x: [0, -5, 5, -5, 5, 0],
    transition: { 
      duration: 0.5, 
      repeat: Infinity,
      repeatDelay: 1
    }
  };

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
    socket.emit('join_game', { playerName, roomId, gameType: selectedGameType });
    setIsJoined(true);
  };

  const handleStart = () => {
    if (!gameState) return;
    socket.emit('start_game', gameState.id);
  };

  const handleDraw = (source: 'deck' | 'discard') => {
    if (!gameState) return;
    if (isMyTurn && gameState.turnPhase === 'discard') {
      setHandShakeKey(prev => prev + 1);
      return;
    }
    socket.emit('draw_card', { roomId: gameState.id, source });
  };

  const handleDiscard = () => {
    if (!gameState) return;
    if (isMyTurn && gameState.turnPhase === 'draw') {
      setPilesShakeKey(prev => prev + 1);
      return;
    }
    if (selectedCardIds.length === 0) return;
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

  const handleSubmitCall = (call: number) => {
    if (!gameState) return;
    socket.emit('submit_call', { roomId: gameState.id, call });
  };

  const handlePlayCard = (cardId: string) => {
    if (!gameState) return;
    socket.emit('play_card', { roomId: gameState.id, cardId });
  };

  const toggleCardSelection = (cardId: string) => {
    if (!gameState) return;

    if (gameState.gameType === 'lakdi') {
      if (!isMyTurn || gameState.roundStatus !== 'playing') return;
      
      // Check if playable according to 'Must Beat' rule
      const card = gameState.players.find(p => p.id === socket.id)?.hand.find(c => c.id === cardId);
      if (!card) return;

      const leadSuit = gameState.currentTrick.length > 0 ? gameState.currentTrick[0].card.suit : null;
      let highestInSuitVal = 0;
      let highestTrumpVal = 0;
      gameState.currentTrick.forEach(p => {
          const val = LAKDI_RANK_VALUES[p.card.rank];
          if (p.card.suit === leadSuit) highestInSuitVal = Math.max(highestInSuitVal, val);
          if (p.card.suit === 'spades') highestTrumpVal = Math.max(highestTrumpVal, val);
      });

      const myHand = gameState.players.find(p => p.id === socket.id)?.hand || [];
      const hasLeadSuit = leadSuit ? myHand.some(c => c.suit === leadSuit) : false;
      
      let playable = true;
      if (leadSuit) {
        if (hasLeadSuit) {
          if (card.suit !== leadSuit) playable = false;
          else {
            const canBeat = myHand.some(c => c.suit === leadSuit && LAKDI_RANK_VALUES[c.rank] > highestInSuitVal);
            if (canBeat && LAKDI_RANK_VALUES[card.rank] <= highestInSuitVal) playable = false;
          }
        } else {
          const hasSpades = myHand.some(c => c.suit === 'spades');
          if (hasSpades) {
            if (card.suit !== 'spades') playable = false;
            else {
              const canBeatTrump = myHand.some(c => c.suit === 'spades' && LAKDI_RANK_VALUES[c.rank] > highestTrumpVal);
              if (canBeatTrump && LAKDI_RANK_VALUES[card.rank] <= highestTrumpVal) playable = false;
            }
          }
        }
      }

      if (!playable) {
        setHandShakeKey(prev => prev + 1);
        return;
      }

      handlePlayCard(cardId);
      return;
    }

    if (isMyTurn && gameState.turnPhase === 'draw') {
      setPilesShakeKey(prev => prev + 1);
      return;
    }
    if (gameState.turnPhase !== 'discard') return;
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
          return [cardId]; // Select only the new card if rank doesn't match
        }
      }
      
      return [...prev, cardId];
    });
  };

  const isMyTurn = useMemo(() => {
    if (!gameState) return false;
    return gameState.players[gameState.currentTurnIndex]?.id === socket.id;
  }, [gameState]);

  const sortedHand = useMemo(() => {
    if (!gameState) return [];
    const myPlayer = gameState.players.find(p => p.id === socket.id);
    if (!myPlayer) return [];

    if (gameState.gameType === 'lakdi') {
      const suiteOrder = { 'spades': 0, 'hearts': 1, 'clubs': 2, 'diamonds': 3, 'joker': 4 };
      const rankOrder = { 'A': 14, 'K': 13, 'Q': 12, 'J': 11, '10': 10, '9': 9, '8': 8, '7': 7, '6': 6, '5': 5, '4': 4, '3': 3, '2': 2, 'Joker': 0 };
      
      return [...myPlayer.hand].sort((a, b) => {
        if (a.suit !== b.suit) {
          return suiteOrder[a.suit] - suiteOrder[b.suit];
        }
        return rankOrder[b.rank] - rankOrder[a.rank];
      });
    }
    return myPlayer.hand;
  }, [gameState]);

  if (!isJoined) {
    return (
      <div className="h-screen flex items-center justify-center p-4 bg-slate-50 overflow-hidden">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md p-8 rounded-[32px] bg-white border border-slate-200 shadow-xl"
        >
            <div className="flex flex-col items-center mb-8">
            <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center mb-4 shadow-sm border border-slate-200">
              <Layers className="text-slate-800 w-8 h-8" />
            </div>
            <h1 className="text-4xl font-bold text-slate-800 tracking-tight mb-2">Play Cards</h1>
            <p className="text-slate-500 text-sm font-medium">Select your game to start</p>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 mb-4">
              <button 
                onClick={() => setSelectedGameType('5patti')}
                className={cn(
                  "py-4 rounded-2xl font-bold transition-all border-2",
                  selectedGameType === '5patti' 
                    ? "bg-slate-800 border-slate-800 text-white shadow-md scale-[1.02]" 
                    : "bg-white border-slate-200 text-slate-500 hover:border-slate-300"
                )}
              >
                5 Patti
              </button>
              <button 
                onClick={() => setSelectedGameType('lakdi')}
                className={cn(
                  "py-4 rounded-2xl font-bold transition-all border-2",
                  selectedGameType === 'lakdi' 
                    ? "bg-slate-800 border-slate-800 text-white shadow-md scale-[1.02]" 
                    : "bg-white border-slate-200 text-slate-500 hover:border-slate-300"
                )}
              >
                Lakdi
              </button>
            </div>
            
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5 ml-1">Your Name</label>
              <input 
                type="text" 
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Enter your name"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-800 font-medium placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-300 transition-all shadow-inner"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5 ml-1">Room ID (Optional)</label>
              <input 
                type="text" 
                value={roomId}
                onChange={(e) => setRoomId(e.target.value.toUpperCase())}
                placeholder="Leave blank for new room"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-800 font-medium placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-300 transition-all shadow-inner"
              />
            </div>
            <button 
              onClick={handleJoin}
              disabled={!playerName.trim()}
              className="w-full bg-slate-800 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-4 rounded-xl transition-all shadow-md flex items-center justify-center gap-2 mt-2"
            >
              <Play className="w-4 h-4" /> Start {selectedGameType === '5patti' ? '5 Patti' : 'Lakdi'}
            </button>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-2">
              <Info className="w-3 h-3" /> Quick Rules
            </h3>
            <ul className="text-sm text-slate-500 font-medium space-y-2">
              <li className="flex items-start gap-2">
                <span className="text-slate-800 font-bold">•</span>
                Goal: Minimize your hand sum to win.
              </li>
              <li className="flex items-start gap-2">
                <span className="text-slate-800 font-bold">•</span>
                Joker = -1, Ace = 1, Number 5 = 0.
              </li>
              <li className="flex items-start gap-2">
                <span className="text-slate-800 font-bold">•</span>
                Draw 1, Discard 1 or more of the same rank.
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
      <div className="h-screen flex items-center justify-center p-4 bg-slate-50 overflow-hidden">
        <div className="w-full max-w-2xl">
          <div className="flex justify-between items-end mb-8 pl-1">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-1">Room Code</h2>
              <p className="text-4xl font-black tracking-tight text-slate-800 drop-shadow-sm">{gameState.id}</p>
            </div>
            <div className="text-right">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-1">Players</p>
              <p className="text-2xl font-bold text-slate-800">{gameState.players.length} / 8</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
            {gameState.players.map((player, idx) => (
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                key={player.id}
                className="bg-white border border-slate-200 shadow-sm p-4 rounded-[20px] flex items-center gap-4"
              >
                <div className="w-10 h-10 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 font-bold shadow-inner">
                  {idx + 1}
                </div>
                <div className="flex-1">
                  <p className="text-slate-800 font-bold">{player.name} {player.id === socket.id && <span className="text-slate-400 font-medium text-xs">(You)</span>}</p>
                  <p className="text-xs text-slate-400 font-medium">Ready to play</p>
                </div>
                <CheckCircle2 className="text-slate-800 w-5 h-5 opacity-50" />
              </motion.div>
            ))}
          </div>

          <button 
            onClick={handleStart}
            disabled={gameState.players.length < 2}
            className="w-full bg-slate-800 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-5 rounded-2xl transition-all shadow-lg flex items-center justify-center gap-2"
          >
            <Play className="w-5 h-5 fill-current" />
            Start Match (10 Rounds)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen bg-slate-50 flex flex-col overflow-hidden text-slate-800">
      {/* Sleek Minimal Header */}
      <header className="p-3 px-6 flex justify-between items-center bg-transparent z-50 shrink-0">
        <div className="flex items-center gap-3">
          <div className="bg-white p-2 rounded-xl shadow-sm border border-slate-200">
            <Layers className="w-5 h-5 text-slate-800" />
          </div>
          <div>
            <h1 className="font-bold text-lg leading-none tracking-tight">{gameState.gameType === '5patti' ? '5 Patti' : 'Lakdi'}</h1>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Round {gameState.roundNumber} / {gameState.totalRounds}</p>
          </div>
        </div>

        <div className="flex items-center gap-3 md:gap-8 bg-white/80 backdrop-blur-sm md:bg-white px-4 md:px-6 py-2 rounded-full shadow-sm border border-slate-200">
          <div className="hidden sm:block text-center">
            <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Room</p>
            <p className="text-sm font-black tracking-tight">{gameState.id}</p>
          </div>
          <div className="hidden sm:block h-6 w-px bg-slate-200" />
          <div className="text-center">
            <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Turn</p>
            <p className="text-sm font-bold text-blue-600">{gameState.players[gameState.currentTurnIndex].name}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="bg-white border border-slate-200 px-3 py-1.5 rounded-full shadow-sm flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            <span className="text-xs font-bold">{gameState.players.length}</span>
          </div>
        </div>
      </header>

      <main className="flex-1 relative overflow-hidden flex flex-col p-4 md:p-8 items-center justify-center min-h-0">
        <AnimatePresence>
          {error && (
            <motion.div 
              initial={{ opacity: 0, y: -20, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -20, scale: 0.9 }}
              className="absolute top-4 left-1/2 -translate-x-1/2 z-[100] bg-red-50 border border-red-200 text-red-600 px-6 py-3 rounded-full shadow-lg flex items-center gap-2 font-bold text-sm"
            >
              <XCircle className="w-5 h-5" />
              {error}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Action Log / Current Turn */}
        <div className="absolute top-2 sm:top-4 right-2 sm:right-8 z-20 flex flex-col items-end gap-2 sm:gap-3">
          <div className="bg-white/90 backdrop-blur-sm border border-slate-200 px-3 sm:px-4 py-1.5 sm:py-2 rounded-full shadow-sm text-[10px] sm:text-xs font-medium text-slate-500 max-w-[150px] sm:max-w-none truncate">
            {gameState.lastAction}
          </div>
          
          <motion.div 
            key={gameState.currentTurnIndex + gameState.turnPhase}
            initial={{ y: -10, opacity: 0 }}
            animate={isMyTurn ? {
              y: 0, 
              opacity: 1,
              ...jiggleAnimation
            } : {
              y: 0,
              opacity: 1
            }}
            className={cn(
              "px-3 sm:px-5 py-2 sm:py-3 rounded-xl sm:rounded-2xl border shadow-sm flex items-center gap-2 sm:gap-3 transition-colors",
              isMyTurn ? "bg-slate-800 border-slate-700 text-white shadow-md font-bold" : "bg-white/90 backdrop-blur-sm border-slate-200 text-slate-800"
            )}
          >
            <div>
              <p className={cn("text-[8px] sm:text-[9px] uppercase font-bold tracking-wider leading-none", isMyTurn ? "opacity-70" : "text-slate-400")}>
                {isMyTurn ? "Your Turn" : `${gameState.players[gameState.currentTurnIndex].name}'s Turn`}
              </p>
              <p className="text-xs sm:text-sm font-bold mt-1 leading-none">
                {isMyTurn 
                  ? (gameState.gameType === '5patti' 
                      ? (gameState.turnPhase === 'draw' ? "Pick a card" : "Discard card(s)") 
                      : (gameState.roundStatus === 'bidding' ? "Submit Call" : "Play a card"))
                  : (gameState.gameType === '5patti'
                      ? (gameState.turnPhase === 'draw' ? "Picking..." : "Discarding...")
                      : (gameState.roundStatus === 'bidding' ? "Bidding..." : "Playing..."))
                }
              </p>
            </div>
          </motion.div>
        </div>

        {/* The Giant Clean Table (Blurred during bidding) */}
        <div className={cn(
          "relative w-full max-w-6xl h-full max-h-[85vh] bg-slate-100/50 rounded-[60px] md:rounded-[100px] border border-slate-200 shadow-inner flex items-center justify-center transition-all duration-700",
          gameState.roundStatus === 'bidding' && "scale-[0.98] pointer-events-none"
        )}>
          
          {/* Other Players around the table */}
          {gameState.players.map((player, idx) => {
            const totalPlayers = gameState.players.length;
            const myIndex = gameState.players.findIndex(p => p.id === socket.id);
            const isMe = idx === myIndex;
            const isCurrent = gameState.currentTurnIndex === idx;

            if (isMe) return null; // Rendered below outside the blur

            let x = 50;
            let y = 50;
            const relIdx = (idx - myIndex + totalPlayers) % totalPlayers;
            const totalOthers = totalPlayers - 1;
            let angle;
            if (totalOthers === 1) {
              angle = 1.5 * Math.PI; // Top
            } else {
              const ratio = (relIdx - 1) / (totalOthers - 1);
              angle = Math.PI + ratio * Math.PI;
            }
            const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
            const rx = isMobile ? 38 : 42; 
            const ry = isMobile ? 34 : 36; 
            x = 50 + rx * Math.cos(angle);
            y = 50 + ry * Math.sin(angle);

            return (
              <div 
                key={player.id}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-3 z-20"
                style={{ left: `${x}%`, top: `${y}%` }}
              >
                <div className={cn(
                  "px-4 py-2 rounded-full border bg-white flex flex-col items-center gap-1 transition-all shadow-sm",
                  isCurrent ? "border-slate-800 ring-2 ring-slate-200 scale-105" : "border-slate-200"
                )}>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-800">{player.name}</span>
                    <div className="h-3 w-px bg-slate-200" />
                    <span className="text-xs font-medium text-slate-500">{player.score} pts</span>
                  </div>
                  {gameState.gameType === 'lakdi' && (
                    <div className="text-[10px] font-bold text-blue-600 uppercase tracking-tighter">
                      Tricks: {player.tricksWon} / {player.currentCall || '?'}
                    </div>
                  )}
                </div>

                <div className="flex relative -space-x-10 sm:-space-x-12 mt-4 items-center justify-center h-24 sm:h-32">
                  {player.hand.map((card, i) => {
                    const total = player.hand.length;
                    const rot = (i - (total - 1) / 2) * (total > 8 ? 10 : 15);
                    return (
                      <motion.div 
                         key={card.id} 
                         layoutId={card.id}
                         animate={{ opacity: 1, scale: 1 }}
                         transition={{ duration: 0.5, ease: "easeInOut" }}
                         className="w-12 h-18 sm:w-16 sm:h-24 bg-white shadow-md flex items-center justify-center transform transition-transform border-[4px] border-white rounded-xl origin-bottom"
                         style={{ 
                           rotate: `${rot}deg`,
                           zIndex: i 
                         }}
                      >
                         <div className="w-full h-full rounded-lg bg-slate-50 flex items-center justify-center border border-slate-100">
                           <Layers className="w-6 h-6 sm:w-8 sm:h-8 text-slate-200" />
                         </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Center Area */}
          <motion.div 
            animate={pilesShakeKey > 0 ? shakeAnimation : {}}
            key={`piles-shake-${pilesShakeKey}`}
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center z-10 w-full max-w-6xl"
          >
            {gameState.gameType === '5patti' ? (
              <div className="flex items-center gap-4 sm:gap-8 lg:gap-20 scale-90 sm:scale-100">
                {/* Draw Pile */}
                <div className="flex flex-col items-center gap-3">
                  <button 
                    onClick={() => handleDraw('deck')}
                    disabled={!isMyTurn || gameState.turnPhase !== 'draw' || gameState.status !== 'playing'}
                    className={cn(
                      "w-16 h-24 sm:w-24 sm:h-36 md:w-28 md:h-40 bg-white shadow-none flex items-center justify-center transition-all relative border-[3px] sm:border-[5px] border-white rounded-lg sm:rounded-xl",
                      isMyTurn && gameState.turnPhase === 'draw' && "hover:-translate-y-2 cursor-pointer ring-4 ring-slate-100 shadow-none",
                      "disabled:opacity-80 disabled:cursor-not-allowed"
                    )}
                  >
                    <div className="relative w-full h-full">
                      {gameState.deck.slice(-5).map((card, i) => (
                        <motion.div
                          key={card.id}
                          layoutId={card.id}
                          transition={{ duration: 0.5, ease: "easeInOut" }}
                          className="absolute inset-0 bg-white shadow-none flex items-center justify-center p-[2px] border-[5px] border-white rounded-xl"
                          style={{ zIndex: i }}
                        >
                          <CardView card={card} faceDown />
                        </motion.div>
                      ))}
                    </div>
                    <div className="absolute -bottom-3 right-3 bg-white text-xs font-bold px-3 py-1 rounded-full shadow-sm text-slate-600 z-50">
                      {gameState.deck.length}
                    </div>
                  </button>
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Draw</span>
                </div>
    
                {/* Discard Pile */}
                <div className="flex flex-col items-center gap-3">
                  <button 
                    onClick={() => handleDraw('discard')}
                    disabled={!isMyTurn || gameState.turnPhase !== 'draw' || gameState.status !== 'playing' || gameState.discardPile.length === 0}
                    className={cn(
                      "w-16 h-24 sm:w-24 sm:h-36 md:w-28 md:h-40 transition-all relative bg-white shadow-md flex items-center justify-center border-[3px] sm:border-[5px] border-white rounded-lg sm:rounded-xl",
                      isMyTurn && gameState.turnPhase === 'draw' && gameState.discardPile.length > 0 && "hover:-translate-y-2 cursor-pointer ring-4 ring-slate-100 shadow-xl",
                      "disabled:opacity-80 disabled:cursor-not-allowed"
                    )}
                  >
                    {gameState.discardPile.length > 0 ? (
                      <div className="relative w-full h-full">
                        {gameState.discardPile.slice(-6).map((card, i) => {
                          const hash = card.id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
                          const rot = (hash % 20) - 10;
                          const offX = (hash % 10) - 5;
                          const offY = (hash % 10) - 5;
                          
                          return (
                            <motion.div
                              key={card.id}
                              layoutId={card.id}
                              transition={{ duration: 0.5, ease: "easeInOut" }}
                              className="absolute inset-0 p-[2px] bg-white shadow-sm border-[5px] border-white rounded-xl"
                              style={{
                                rotate: rot,
                                x: offX,
                                y: offY,
                                zIndex: i
                              }}
                            >
                              <CardView card={card} />
                            </motion.div>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="text-slate-300 text-sm font-bold tracking-widest uppercase">Empty</span>
                    )}
                  </button>
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Discard</span>
                </div>
    
                {/* Pending Discard Pile */}
                <div className="flex flex-col items-center gap-3">
                  <div className="w-16 h-24 sm:w-24 sm:h-36 md:w-28 md:h-40 relative flex items-center justify-center border-[3px] sm:border-[5px] border-slate-200/50 bg-white/30 rounded-lg sm:rounded-xl pointer-events-none">
                    {gameState.pendingDiscard && gameState.pendingDiscard.length > 0 ? (
                      <div className="relative w-full h-full">
                        {gameState.pendingDiscard.map((card, i) => {
                          const hash = card.id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
                          const rot = (hash % 20) - 10;
                          const offX = (hash % 10) - 5;
                          const offY = (hash % 10) - 5;
                          
                          return (
                            <motion.div
                              key={card.id}
                              layoutId={card.id}
                              transition={{ duration: 0.5, ease: "easeInOut" }}
                              className="absolute inset-0 p-[2px] bg-white shadow-md border-[5px] border-amber-200 rounded-xl"
                              style={{
                                rotate: rot,
                                x: offX,
                                y: offY,
                                zIndex: i
                              }}
                            >
                              <CardView card={card} />
                            </motion.div>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="text-slate-300 text-[10px] md:text-xs font-bold tracking-widest uppercase">Empty</span>
                    )}
                  </div>
                  <span className="text-[10px] font-bold text-amber-500 uppercase tracking-widest text-center whitespace-nowrap leading-tight">Just<br/>Discarded</span>
                </div>
              </div>
            ) : (
              // Lakdi Trick Area
              <div className="flex -space-x-12 sm:-space-x-16 items-center justify-center min-h-[220px]">
                <AnimatePresence>
                  {gameState.currentTrick.map((play, i) => {
                    const winnerId = gameState.lastTrickWinnerId;
                    const winnerIdx = gameState.players.findIndex(p => p.id === winnerId);
                    const myIdx = gameState.players.findIndex(p => p.id === socket.id);
                    const relWinnerIdx = (winnerIdx - myIdx + gameState.players.length) % gameState.players.length;

                    // Calculate exit vectors based on relative positions
                    let exitX = 0;
                    let exitY = 0;
                    if (relWinnerIdx === 0) exitY = 600; // Bottom (me)
                    else if (relWinnerIdx === 1) exitX = -600; // Left
                    else if (relWinnerIdx === 2) exitY = -600; // Top
                    else if (relWinnerIdx === 3) exitX = 600; // Right

                    return (
                      <motion.div
                        key={play.card.id}
                        layoutId={play.card.id}
                        initial={{ scale: 0, opacity: 0, x: -100 }}
                        animate={{ 
                          scale: 1, 
                          opacity: 1, 
                          x: 0,
                          rotate: (i - (gameState.currentTrick.length - 1) / 2) * 8 
                        }}
                        exit={{ 
                          x: exitX, 
                          y: exitY, 
                          scale: 0.5, 
                          opacity: 0,
                          transition: { duration: 0.8, ease: "anticipate" }
                        }}
                        className="w-20 h-32 sm:w-28 sm:h-40 md:w-32 md:h-48 bg-white border-[4px] border-white rounded-xl shadow-xl relative preserve-3d"
                        style={{ zIndex: i }}
                      >
                        <CardView card={play.card} />
                        <div className="absolute -top-10 left-1/2 -translate-x-1/2 whitespace-nowrap bg-slate-800 text-white text-[10px] sm:text-xs px-3 py-1 rounded-full font-bold shadow-lg">
                          {gameState.players.find(p => p.id === play.playerId)?.name}
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
                {gameState.currentTrick.length === 0 && !gameState.lastTrickWinnerId && (
                  <div className="text-slate-400 font-bold uppercase tracking-[0.3em] text-sm opacity-20 border-2 border-dashed border-slate-300 px-8 py-12 rounded-[40px]">
                    Waiting for Trick
                  </div>
                )}
              </div>
            )}
          </motion.div>
        </div>
      </main>

        {/* Local Player UI (Sharp and focused) */}
        {gameState.players.map((player, idx) => {
          const myIndex = gameState.players.findIndex(p => p.id === socket.id);
          const isMe = idx === myIndex;
          if (!isMe) return null;

          const leadSuit = gameState.gameType === 'lakdi' && gameState.currentTrick.length > 0 ? gameState.currentTrick[0].card.suit : null;
          
          let highestInSuitVal = 0;
          let highestTrumpVal = 0;
          if (leadSuit) {
              gameState.currentTrick.forEach(p => {
                  const val = LAKDI_RANK_VALUES[p.card.rank];
                  if (p.card.suit === leadSuit) highestInSuitVal = Math.max(highestInSuitVal, val);
                  if (p.card.suit === 'spades') highestTrumpVal = Math.max(highestTrumpVal, val);
              });
          }

          const hasLeadSuit = leadSuit ? player.hand.some(c => c.suit === leadSuit) : false;
          const hasSpades = player.hand.some(c => c.suit === 'spades');

          const isPlayable = (card: Card) => {
            if (gameState.gameType !== 'lakdi' || gameState.roundStatus !== 'playing' || !isMyTurn) return false;
            if (!leadSuit) return true;
            
            if (hasLeadSuit) {
               if (card.suit !== leadSuit) return false;
               const canBeat = player.hand.some(c => c.suit === leadSuit && LAKDI_RANK_VALUES[c.rank] > highestInSuitVal);
               if (canBeat) return LAKDI_RANK_VALUES[card.rank] > highestInSuitVal;
               return true;
            } else {
               if (hasSpades) {
                  if (card.suit !== 'spades') return false;
                  const canBeatTrump = player.hand.some(c => c.suit === 'spades' && LAKDI_RANK_VALUES[c.rank] > highestTrumpVal);
                  if (canBeatTrump) return LAKDI_RANK_VALUES[card.rank] > highestTrumpVal;
                  return true;
               }
               return true; 
            }
          };

          return (
            <div 
                key={player.id} 
                className={cn(
                  "absolute flex flex-col md:flex-row items-center md:items-end gap-3 sm:gap-4 md:gap-8 z-[100] w-full max-w-4xl px-4 justify-center bottom-2 sm:bottom-4 md:bottom-[2%] transition-all duration-500",
                  gameState.roundStatus === 'bidding' && "scale-110 drop-shadow-2xl translate-y-[-10%]"
                )}
                style={{ left: '50%', transform: 'translateX(-50%)' }}
            >
              <div className="bg-slate-800/90 backdrop-blur-sm border border-slate-700 px-6 sm:px-8 py-2 md:w-64 rounded-full shadow-lg flex items-center justify-center gap-3 md:mb-6">
                <p className="text-xs font-bold text-white text-center">
                  {gameState.gameType === '5patti' 
                    ? `HAND SUM: ${calculateHandSum(player.hand)}`
                    : `TRICKS: ${player.tricksWon} / ${player.currentCall || '?'}`
                  }
                </p>
              </div>

              <div className="flex flex-col md:flex-row items-center justify-center gap-2 md:gap-0">
                {/* Rows for mobile, single container for desktop */}
                {(gameState.gameType === 'lakdi' && (typeof window !== 'undefined' && window.innerWidth < 640)) ? (
                  <div className="flex flex-col items-center -space-y-16">
                    <div className="flex -space-x-10">
                      {sortedHand.slice(0, 7).map((card) => {
                        const playable = isPlayable(card);
                        const isSelected = selectedCardIds.includes(card.id);
                        return (
                          <motion.div
                            key={card.id}
                            layoutId={card.id}
                            transition={{ duration: 0.5, ease: "easeInOut" }}
                            onClick={() => toggleCardSelection(card.id)}
                            className={cn(
                              "relative transition-all duration-300 cursor-pointer bg-white shadow-md shrink-0 border-[3px] border-white rounded-lg w-20 h-32",
                              isSelected && "-translate-y-4 shadow-xl ring-2 ring-slate-100",
                              playable && "-translate-y-4 shadow-lg ring-1 ring-blue-100"
                            )}
                          >
                            <CardView card={card} />
                          </motion.div>
                        );
                      })}
                    </div>
                    {/* Row 2 */}
                    <div
                      className={cn(
                        "flex -space-x-12 scale-110 z-10",
                        sortedHand.length > 7 && "-mt-4"
                      )}
                    >
                      {sortedHand.slice(7).map((card) => {
                        const playable = isPlayable(card);
                        const isSelected = selectedCardIds.includes(card.id);
                        return (
                          <motion.div
                            key={card.id}
                            layoutId={card.id}
                            transition={{ duration: 0.5, ease: "easeInOut" }}
                            onClick={() => toggleCardSelection(card.id)}
                            className={cn(
                              "relative transition-all duration-300 cursor-pointer bg-white shadow-md shrink-0 border-[3px] border-white rounded-lg w-20 h-32",
                              isSelected && "-translate-y-4 shadow-xl ring-2 ring-slate-100",
                              playable && "-translate-y-4 shadow-lg ring-1 ring-blue-100"
                            )}
                          >
                            <CardView card={card} />
                          </motion.div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <motion.div 
                    animate={isMe && handShakeKey > 0 ? shakeAnimation : {}}
                    key={`hand-shake-${handShakeKey}`}
                    className={cn(
                      "flex relative items-center justify-center",
                      gameState.gameType === 'lakdi' ? "-space-x-8 sm:-space-x-10 md:-space-x-12 lg:-space-x-16" : "-space-x-4 sm:space-x-2 md:space-x-3"
                    )}
                  >
                    {sortedHand.map((card) => {
                      const playable = isPlayable(card);
                      const isSelected = selectedCardIds.includes(card.id);
                      
                      return (
                        <motion.div
                          key={card.id}
                          layoutId={card.id}
                          animate={{ scale: 1 }}
                          transition={{ duration: 0.5, ease: "easeInOut" }}
                          onClick={() => toggleCardSelection(card.id)}
                            className={cn(
                            "relative transition-all duration-300 cursor-pointer bg-white shadow-md shrink-0 border-[3px] sm:border-[5px] border-white rounded-lg sm:rounded-xl",
                            gameState.gameType === 'lakdi' 
                              ? "w-12 h-20 sm:w-16 sm:h-24 md:w-24 md:h-36 lg:w-28 lg:h-44" 
                              : "w-14 h-22 sm:w-20 sm:h-32 md:w-28 md:h-44 lg:w-32 lg:h-52",
                            isSelected && "-translate-y-4 sm:-translate-y-6 shadow-xl ring-2 sm:ring-4 ring-slate-100",
                            playable && "-translate-y-4 md:-translate-y-8 shadow-lg ring-1 ring-blue-100"
                          )}
                        >
                          <CardView card={card} />
                        </motion.div>
                      );
                    })}
                  </motion.div>
                )}
              </div>

              <div className="grid grid-cols-2 lg:flex lg:flex-col gap-2 w-full max-w-[320px] lg:w-auto justify-center mb-8 lg:mb-6">
                {gameState.gameType === '5patti' ? (
                  <>
                    <button 
                      onClick={handleDiscard}
                      disabled={!isMyTurn || gameState.turnPhase !== 'discard' || selectedCardIds.length === 0}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed text-white text-[11px] sm:text-sm font-bold rounded-full transition-all flex items-center justify-center gap-1.5 shadow-md"
                    >
                      <ArrowRight className="w-3.5 h-3.5" /> Discard ({selectedCardIds.length})
                    </button>
                    <button 
                      onClick={handleShow}
                      disabled={!isMyTurn || gameState.turnPhase !== 'discard' || gameState.turnsCompletedInRound < gameState.players.length * 2}
                      className="px-4 py-2 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed text-slate-800 text-[11px] sm:text-sm font-bold rounded-full transition-all flex items-center justify-center gap-1.5 shadow-sm border border-slate-200"
                    >
                      <Trophy className="w-3.5 h-3.5 text-amber-500" /> Show
                    </button>
                  </>
                ) : (gameState.roundStatus === 'bidding' || (typeof window !== 'undefined' && window.innerWidth < 640)) ? null : (
                  // Playing phase in Lakdi - no explicit buttons needed (user clicks cards)
                  <div className="flex flex-col items-center gap-1 opacity-60">
                      <div className="bg-slate-100 px-3 py-1 rounded-full border border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                        Playing Trick
                      </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <AnimatePresence>
        {gameState.roundStatus === 'bidding' && (
          <motion.div 
            initial={{ opacity: 0, y: 20, x: '-50%' }}
            animate={{ opacity: 1, y: 0, x: '-50%' }}
            exit={{ opacity: 0, y: 20, x: '-50%' }}
            className={cn(
               "fixed bottom-[40%] sm:bottom-[35%] md:bottom-[45%] left-1/2 z-[150] w-full max-w-[280px] bg-white/95 border border-slate-200 rounded-[28px] p-5 shadow-2xl flex flex-col items-center",
               !isMyTurn && "opacity-60 grayscale-[0.3]"
            )}
          >
            <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center mb-3 border border-blue-100">
              <Trophy className="w-5 h-5 text-blue-600" />
            </div>
            <h2 className="text-sm font-black text-slate-800 tracking-tight mb-1">Make Your Call</h2>
            
            <div className="w-full flex flex-col items-center gap-4 mt-2">
              <div className="w-full flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Tricks: {localBid}</span>
                <div className="h-6 w-6 rounded bg-blue-600 flex items-center justify-center text-white text-[11px] font-black">
                  {localBid}
                </div>
              </div>
              
              <input 
                type="range"
                min="2"
                max="13"
                step="1"
                value={localBid}
                onChange={(e) => setLocalBid(parseInt(e.target.value))}
                disabled={!isMyTurn}
                className="w-full h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-blue-600"
              />
              
              <button
                onClick={() => handleSubmitCall(localBid)}
                disabled={!isMyTurn}
                className={cn(
                  "w-full py-2.5 mt-1 rounded-xl font-bold text-xs transition-all shadow-md flex items-center justify-center gap-2",
                  isMyTurn 
                    ? "bg-slate-800 text-white hover:bg-slate-700" 
                    : "bg-slate-50 text-slate-300 cursor-not-allowed"
                )}
              >
                {isMyTurn ? "Submit My Bid" : "Wait..."}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {(gameState.status === 'round_end' || gameState.status === 'game_end') && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="fixed inset-0 z-[200] bg-slate-900/40 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div 
              initial={{ scale: 0.95, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              className="w-full max-w-xl bg-white border border-slate-200 rounded-[32px] p-6 shadow-2xl max-h-[90vh] flex flex-col"
            >
              <div className="text-center mb-6 shrink-0">
                <h2 className="text-3xl font-black text-slate-800 tracking-tight mb-2">
                  {gameState.status === 'game_end' ? "Final Results" : `Round ${gameState.roundNumber} Results`}
                </h2>
                <div className="inline-block bg-slate-100 px-4 py-1.5 rounded-full border border-slate-200 text-sm font-bold text-slate-600">
                  {gameState.lastAction}
                </div>
              </div>

              <div className="space-y-3 mb-6 overflow-y-auto no-scrollbar flex-1 px-2">
                {gameState.players.sort((a, b) => gameState.gameType === '5patti' ? a.score - b.score : b.score - a.score).map((player, idx) => (
                  <div key={player.id} className="bg-slate-50 border border-slate-200 p-3 rounded-2xl flex items-center gap-4">
                    <div className="w-10 h-10 rounded-full bg-white border border-slate-200 shadow-sm flex items-center justify-center font-black text-slate-800">
                      {idx + 1}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-800">{player.name}</span>
                        {player.id === socket.id && <CheckCircle2 className="w-4 h-4 text-green-500" />}
                      </div>
                      <div className="flex flex-wrap gap-2 mt-1">
                        {gameState.gameType === 'lakdi' && (
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                            Call: {player.currentCall} | Tricks: {player.tricksWon}
                          </span>
                        )}
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                          Round: {player.roundScores[player.roundScores.length - 1] > 0 ? "+" : ""}{player.roundScores[player.roundScores.length - 1]}
                        </span>
                      </div>
                      <div className="flex gap-1 mt-2">
                        {player.hand.map(c => (
                          <div key={c.id} className="text-[9px] font-bold bg-white border border-slate-200 px-1 py-0.5 rounded">
                            {c.rank}{getSuitSymbol(c.suit)}
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">Total</p>
                      <p className="text-xl font-black text-slate-800 leading-none">{player.score.toFixed(1)}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="shrink-0 pt-2">
                {gameState.status === 'game_end' ? (
                  <button 
                    onClick={() => window.location.reload()}
                    className="w-full bg-slate-800 hover:bg-slate-700 text-white font-bold py-4 rounded-xl transition-all flex items-center justify-center gap-2 shadow-md"
                  >
                    <RotateCcw className="w-5 h-5" />
                    Play Again
                  </button>
                ) : (
                  <button 
                    onClick={handleNextRound}
                    className="w-full bg-slate-800 hover:bg-slate-700 text-white font-bold py-4 rounded-xl transition-all flex items-center justify-center gap-2 shadow-md"
                  >
                    Next Round
                    <ArrowRight className="w-5 h-5" />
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
      <div className="w-full h-full shadow-sm bg-slate-100 flex items-center justify-center rounded-xl">
        <Layers className="text-slate-300 w-6 h-6" />
      </div>
    );
  }

  if (imgError) {
    const symbol = getSuitSymbol(card.suit);
    const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
    return (
      <div className={cn(
        "w-full h-full flex flex-col items-center justify-between p-2 bg-white rounded-xl",
        isRed ? "text-red-500" : "text-slate-800"
      )}>
        <div className="w-full flex justify-start">
          <span className="text-xs md:text-sm font-bold leading-none">{card.rank}</span>
        </div>
        <div className="text-2xl md:text-3xl">{symbol}</div>
        <div className="w-full flex justify-end rotate-180">
          <span className="text-xs md:text-sm font-bold leading-none">{card.rank}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full bg-transparent flex items-center justify-center overflow-hidden rounded-xl">
      <img 
        src={imageUrl} 
        alt={`${card.rank} of ${card.suit}`}
        className="w-full h-full object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.05)] scale-[1.05]"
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
