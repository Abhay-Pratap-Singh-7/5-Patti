import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import { createServer as createViteServer } from "vite";
import path from "path";
import { v4 as uuidv4 } from "uuid";
import { GameState, Player, Card } from "./src/types";
import { createDeck, calculateHandSum } from "./src/gameUtils";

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

    socket.on("join_game", ({ playerName, roomId }: { playerName: string; roomId?: string }) => {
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
          totalRounds: 10,
          status: "waiting",
          turnPhase: "discard",
          turnsCompletedInRound: 0,
          showCallerId: null,
          lastAction: "Waiting for players...",
          pendingDiscard: [],
        };
      }

      const game = games[id];
      if (game.status !== "waiting") {
        socket.emit("error", "Game already in progress");
        return;
      }

      if (game.players.length >= 8) {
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
      };

      game.players.push(newPlayer);
      io.to(id).emit("game_state", game);
    });

    socket.on("start_game", (roomId: string) => {
      const game = games[roomId];
      if (!game || game.players.length < 2) return;

      startNewRound(game);
      io.to(roomId).emit("game_state", game);
    });

    socket.on("draw_card", ({ roomId, source }: { roomId: string; source: "deck" | "discard" }) => {
      const game = games[roomId];
      if (!game || game.status !== "playing" || game.turnPhase !== "draw") return;

      const currentPlayer = game.players[game.currentTurnIndex];
      if (currentPlayer.id !== socket.id) return;

      let drawnCard: Card | undefined;
      if (source === "deck") {
        drawnCard = game.deck.pop();
        if (game.deck.length === 0) {
          // Reshuffle discard pile if deck is empty
          const topDiscard = game.discardPile.pop()!;
          game.deck = createDeck().filter(c => !game.discardPile.some(dc => dc.id === c.id) && !game.players.some(p => p.hand.some(hc => hc.id === c.id)) && c.id !== topDiscard.id);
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
      if (!game || game.status !== "playing" || game.turnPhase !== "discard") return;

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

    socket.on("show_cards", (roomId: string) => {
      const game = games[roomId];
      if (!game || game.status !== "playing" || game.turnPhase !== "discard") return;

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

  function startNewRound(game: GameState) {
    game.deck = createDeck();
    game.discardPile = [];
    game.status = "playing";
    game.turnPhase = "discard";
    game.turnsCompletedInRound = 0;
    game.showCallerId = null;
    game.pendingDiscard = [];
    game.currentTurnIndex = (game.roundNumber - 1) % game.players.length; // Rotate starting player

    // Deal 5 cards to each player
    game.players.forEach(player => {
      player.hand = game.deck.splice(0, 5);
    });

    // Start discard pile
    game.discardPile.push(game.deck.pop()!);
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
