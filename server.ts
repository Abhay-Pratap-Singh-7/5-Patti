import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import { createServer as createViteServer } from "vite";
import path from "path";
import { v4 as uuidv4 } from "uuid";
import { GameState, Player, Card } from "./src/types";
import { createDeck, calculateHandSum, getTrickWinnerIndex, LAKDI_RANK_VALUES } from "./src/gameUtils";

async function startServer() {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
  });

  const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3000;

  // In-memory game state
  const games: Record<string, GameState> = {};

  io.on("connection", (socket) => {
    console.log("User connected:", socket.id);

    socket.on("join_game", ({ playerName, roomId, gameType }: { playerName: string; roomId?: string; gameType: '5patti' | 'lakdi' }) => {
      const id = roomId || uuidv4().substring(0, 6).toUpperCase();
      socket.join(id);

      if (!games[id]) {
        games[id] = {
          id,
          players: [],
          deck: [],
          discardPile: [],
          currentTurnIndex: 0,
          roundNumber: 1,
          totalRounds: gameType === 'lakdi' ? 5 : 10,
          status: "waiting",
          turnPhase: "discard",
          turnsCompletedInRound: 0,
          showCallerId: null,
          lastAction: "Waiting for players...",
          pendingDiscard: [],
          gameType: gameType || '5patti',
          roundStatus: 'bidding',
          currentTrick: [],
          trickLeaderIndex: 0,
          lastTrickWinnerId: null,
        };
      }

      const game = games[id];
      if (game.status !== "waiting") {
        socket.emit("error", "Game already in progress");
        return;
      }

      if (game.gameType === 'lakdi' && game.players.length >= 4) {
        socket.emit("error", "Lakdi is limited to 4 players");
        return;
      }
      if (game.gameType === '5patti' && game.players.length >= 8) {
        socket.emit("error", "Room is full");
        return;
      }

      const newPlayer: Player = {
        id: socket.id,
        name: playerName,
        hand: [],
        score: 0,
        roundScores: [],
        isReady: false,
        tricksWon: 0,
        currentCall: 0,
      };

      game.players.push(newPlayer);
      io.to(id).emit("game_state", game);
    });

    socket.on("start_game", (roomId: string) => {
      const game = games[roomId];
      if (!game) return;
      if (game.gameType === 'lakdi' && game.players.length !== 4) {
        socket.emit("error", "Lakdi requires exactly 4 players");
        return;
      }
      if (game.players.length < 2) return;

      startNewRound(game);
      io.to(roomId).emit("game_state", game);
    });

    socket.on("draw_card", ({ roomId, source }: { roomId: string; source: "deck" | "discard" }) => {
      const game = games[roomId];
      if (!game || game.status !== "playing" || game.gameType !== '5patti' || game.turnPhase !== "draw") return;

      const currentPlayer = game.players[game.currentTurnIndex];
      if (currentPlayer.id !== socket.id) return;

      let drawnCard: Card | undefined;
      if (source === "deck") {
        drawnCard = game.deck.pop();
        if (game.deck.length === 0) {
          // Reshuffle discard pile if deck is empty
          const topDiscard = game.discardPile.pop()!;
          game.deck = createDeck(false).filter(c => !game.discardPile.some(dc => dc.id === c.id) && !game.players.some(p => p.hand.some(hc => hc.id === c.id)) && c.id !== topDiscard.id);
          game.discardPile = [topDiscard];
        }
      } else {
        // Discard source
        drawnCard = game.discardPile.pop();

        if (!drawnCard) {
          return; // No valid card to draw from discard
        }
      }

      if (drawnCard) {
        currentPlayer.hand.push(drawnCard);
        
        // Move pending discard to discard pile
        if (game.pendingDiscard && game.pendingDiscard.length > 0) {
          game.discardPile.push(...game.pendingDiscard);
        }
        
        // Next turn
        game.currentTurnIndex = (game.currentTurnIndex + 1) % game.players.length;
        game.turnsCompletedInRound++;
        game.turnPhase = "discard";
        game.pendingDiscard = [];
        game.lastAction = `${currentPlayer.name} drew from ${source}`;
        
        io.to(roomId).emit("game_state", game);
      }
    });

    socket.on("discard_cards", ({ roomId, cardIds }: { roomId: string; cardIds: string[] }) => {
      const game = games[roomId];
      if (!game || game.status !== "playing" || game.gameType !== '5patti' || game.turnPhase !== "discard") return;

      const currentPlayer = game.players[game.currentTurnIndex];
      if (currentPlayer.id !== socket.id) return;

      // Validate cards are in hand and have same rank
      const cardsToDiscard = currentPlayer.hand.filter(c => cardIds.includes(c.id));
      if (cardsToDiscard.length === 0) return;
      
      const firstRank = cardsToDiscard[0].rank;
      const allSameRank = cardsToDiscard.every(c => c.rank === firstRank);
      if (!allSameRank) return;

      // Remove from hand, add to pendingDiscard temporarily
      currentPlayer.hand = currentPlayer.hand.filter(c => !cardIds.includes(c.id));
      game.pendingDiscard = cardsToDiscard;

      // Now phase is draw
      game.turnPhase = "draw";
      game.lastAction = `${currentPlayer.name} discarded ${cardsToDiscard.length} card(s)`;
      
      io.to(roomId).emit("game_state", game);
    });

    socket.on("submit_call", ({ roomId, call }: { roomId: string; call: number }) => {
      const game = games[roomId];
      if (!game || game.gameType !== 'lakdi' || game.roundStatus !== 'bidding') return;

      const currentPlayer = game.players[game.currentTurnIndex];
      if (currentPlayer.id !== socket.id) return;

      currentPlayer.currentCall = call;
      game.currentTurnIndex = (game.currentTurnIndex + 1) % game.players.length;
      
      // If all players have called, start playing
      if (game.players.every(p => p.currentCall > 0)) {
        game.roundStatus = 'playing';
        game.currentTurnIndex = game.trickLeaderIndex;
        game.lastAction = "Bidding finished. Game starts!";
      } else {
        game.lastAction = `${currentPlayer.name} called ${call}`;
      }

      io.to(roomId).emit("game_state", game);
    });

    socket.on("play_card", ({ roomId, cardId }: { roomId: string; cardId: string }) => {
      const game = games[roomId];
      if (!game || game.gameType !== 'lakdi' || game.roundStatus !== 'playing') return;

      const currentPlayer = game.players[game.currentTurnIndex];
      if (currentPlayer.id !== socket.id) return;

      const cardToPlay = currentPlayer.hand.find(c => c.id === cardId);
      if (!cardToPlay) return;

      // Rule Validation: Follow suit and try to beat
      if (game.currentTrick.length > 0) {
        const leadSuit = game.currentTrick[0].card.suit;
        const hasLeadSuit = currentPlayer.hand.some(c => c.suit === leadSuit);
        
        // Find highest in trick so far
        let highestInSuitVal = 0;
        let highestTrumpVal = 0;
        game.currentTrick.forEach(p => {
            const val = LAKDI_RANK_VALUES[p.card.rank];
            if (p.card.suit === leadSuit) highestInSuitVal = Math.max(highestInSuitVal, val);
            if (p.card.suit === 'spades') highestTrumpVal = Math.max(highestTrumpVal, val);
        });

        if (hasLeadSuit) {
          if (cardToPlay.suit !== leadSuit) {
            socket.emit("error", `Must follow suit: ${leadSuit}`); return;
          }
          // Must beat highest if possible
          const canBeat = currentPlayer.hand.some(c => c.suit === leadSuit && LAKDI_RANK_VALUES[c.rank] > highestInSuitVal);
          if (canBeat && LAKDI_RANK_VALUES[cardToPlay.rank] <= highestInSuitVal) {
            socket.emit("error", `Must beat highest ${leadSuit} card shown: ${highestInSuitVal}`); return;
          }
        } else {
          // Rule Validation: Must play a higher spade if possible
          const hasSpades = currentPlayer.hand.some(c => c.suit === 'spades');
          if (hasSpades) {
            if (cardToPlay.suit !== 'spades') {
              socket.emit("error", "Must play a spade if you don't have lead suit"); return;
            }
            const canBeatTrump = currentPlayer.hand.some(c => c.suit === 'spades' && LAKDI_RANK_VALUES[c.rank] > highestTrumpVal);
            if (canBeatTrump && LAKDI_RANK_VALUES[cardToPlay.rank] <= highestTrumpVal) {
               socket.emit("error", "Must play a higher spade than current highest trump"); return;
            }
          }
        }
      }

      // Remove card from hand
      currentPlayer.hand = currentPlayer.hand.filter(c => c.id !== cardId);
      game.currentTrick.push({ playerId: currentPlayer.id, card: cardToPlay });

      // If trick complete
      if (game.currentTrick.length === game.players.length) {
        const winnerRelIdx = getTrickWinnerIndex(game.currentTrick);
        const trickWinnerId = game.currentTrick[winnerRelIdx].playerId;
        const winner = game.players.find(p => p.id === trickWinnerId)!;
        
        game.lastTrickWinnerId = trickWinnerId;
        game.lastAction = `${winner.name} won the trick!`;
        
        // Emit state with full trick shown
        io.to(roomId).emit("game_state", game);

        // Wait then clear
        setTimeout(() => {
          if (!game || game.currentTrick.length === 0) return;

          winner.tricksWon++;
          game.trickLeaderIndex = game.players.indexOf(winner);
          game.currentTurnIndex = game.trickLeaderIndex;
          game.currentTrick = [];
          
          // Check if round end (all 13 cards played)
          if (winner.hand.length === 0 && game.players.every(p => p.hand.length === 0)) {
            calculateLakdiScores(game);
            game.status = "round_end";
            game.roundStatus = "round_end";
          }
          io.to(roomId).emit("game_state", game);
        }, 1500);
        return; // Important: skip the immediate state emit at the end
      } else {
        game.currentTurnIndex = (game.currentTurnIndex + 1) % game.players.length;
        game.lastAction = `${currentPlayer.name} played ${cardToPlay.rank} of ${cardToPlay.suit}`;
      }

      io.to(roomId).emit("game_state", game);
    });

    socket.on("show_cards", (roomId: string) => {
      const game = games[roomId];
      if (!game || game.status !== "playing" || game.gameType !== '5patti' || game.turnPhase !== "discard") return;

      const currentPlayer = game.players[game.currentTurnIndex];
      if (currentPlayer.id !== socket.id) return;

      // Check if at least 2 full rounds completed
      // Every player must have had at least 2 turns.
      // turnsCompletedInRound >= players.length * 2
      if (game.turnsCompletedInRound < game.players.length * 2) {
        socket.emit("error", "Cannot show before 2 full rounds");
        return;
      }

      game.status = "round_end";
      game.showCallerId = currentPlayer.id;
      
      const showPlayerSum = calculateHandSum(currentPlayer.hand);
      let caught = false;
      let catcherName = "";

      game.players.forEach(p => {
        if (p.id !== currentPlayer.id) {
          const otherSum = calculateHandSum(p.hand);
          if (otherSum <= showPlayerSum) {
            caught = true;
            catcherName = p.name;
          }
        }
      });

      if (caught) {
        currentPlayer.score += 50;
        currentPlayer.roundScores.push(50);
        game.lastAction = `${currentPlayer.name} was caught by ${catcherName}! (+50)`;
      } else {
        currentPlayer.score -= 10;
        currentPlayer.roundScores.push(-10);
        game.lastAction = `${currentPlayer.name} had a successful show! (-10)`;
      }

      game.players.forEach(p => {
        if (p.id !== currentPlayer.id || caught) {
          // If caught, show player already got +50. If not caught, show player got -10.
          // Others always get their sum.
          if (p.id !== currentPlayer.id) {
            const sum = calculateHandSum(p.hand);
            p.score += sum;
            p.roundScores.push(sum);
          }
        }
      });

      if (game.roundNumber >= game.totalRounds) {
        game.status = "game_end";
      }

      io.to(roomId).emit("game_state", game);
    });

    socket.on("next_round", (roomId: string) => {
      const game = games[roomId];
      if (!game || game.status !== "round_end") return;

      game.roundNumber++;
      startNewRound(game);
      io.to(roomId).emit("game_state", game);
    });

    socket.on("disconnect", () => {
      console.log("User disconnected:", socket.id);
      // Handle player removal if needed
    });
  });

  function calculateLakdiScores(game: GameState) {
    game.players.forEach(p => {
      let roundScore = 0;
      if (p.tricksWon >= p.currentCall) {
        roundScore = p.currentCall + (p.tricksWon - p.currentCall) * 0.1;
      } else {
        roundScore = -p.currentCall;
      }
      p.score += roundScore;
      p.roundScores.push(roundScore);
    });

    if (game.roundNumber >= game.totalRounds) {
      game.status = "game_end";
    }
  }

  function startNewRound(game: GameState) {
    const isLakdi = game.gameType === 'lakdi';
    game.deck = createDeck(isLakdi);
    game.discardPile = [];
    game.status = "playing";
    game.roundStatus = isLakdi ? 'bidding' : 'playing';
    game.turnPhase = "discard";
    game.turnsCompletedInRound = 0;
    game.showCallerId = null;
    game.pendingDiscard = [];
    game.currentTrick = [];
    game.currentTurnIndex = (game.roundNumber - 1) % game.players.length;
    game.trickLeaderIndex = game.currentTurnIndex;

    const cardsPerPlayer = isLakdi ? 13 : 5;
    game.players.forEach(player => {
      player.hand = game.deck.splice(0, cardsPerPlayer);
      player.tricksWon = 0;
      player.currentCall = 0;
    });

    if (!isLakdi) {
      game.discardPile.push(game.deck.pop()!);
    }
    game.lastAction = `Round ${game.roundNumber} started!`;
  }

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
