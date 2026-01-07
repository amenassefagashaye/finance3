import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { v4 } from "https://deno.land/std@0.177.0/uuid/mod.ts";

// Game State
interface Player {
  id: string;
  name: string;
  phone: string;
  stake: number;
  boardId: number;
  gameType: string;
  balance: number;
  winnings: number;
  socket: WebSocket;
  isAdmin: boolean;
}

interface GameState {
  gameActive: boolean;
  calledNumbers: number[];
  players: Player[];
  currentNumber: number | null;
  adminPassword: string;
  gameType: string;
  autoCallInterval: number | null;
}

// Initialize Game State
const gameState: GameState = {
  gameActive: false,
  calledNumbers: [],
  players: [],
  currentNumber: null,
  adminPassword: "asse2123",
  gameType: "75ball",
  autoCallInterval: null,
};

// Generate unique player ID
function generatePlayerId(): string {
  return v4.generate().substring(0, 8);
}

// Calculate display for number based on game type
function getNumberDisplay(number: number, gameType: string): string {
  if (gameType === "75ball" || gameType === "50ball" || gameType === "pattern") {
    const letters = "BINGO";
    let columnSize, columnIndex;
    
    if (gameType === "75ball" || gameType === "pattern") {
      columnSize = 15;
      columnIndex = Math.floor((number - 1) / columnSize);
    } else {
      columnSize = 10;
      columnIndex = Math.floor((number - 1) / columnSize);
    }
    
    columnIndex = Math.min(columnIndex, 4);
    const letter = letters[columnIndex];
    return `${letter}-${number}`;
  }
  
  return number.toString();
}

// Get number range based on game type
function getNumberRange(gameType: string): [number, number] {
  switch (gameType) {
    case "75ball":
    case "pattern":
      return [1, 75];
    case "90ball":
    case "coverall":
      return [1, 90];
    case "30ball":
      return [1, 30];
    case "50ball":
      return [1, 50];
    default:
      return [1, 75];
  }
}

// Generate unique random number
function generateRandomNumber(gameType: string): number {
  const [min, max] = getNumberRange(gameType);
  let number: number;
  
  do {
    number = Math.floor(Math.random() * (max - min + 1)) + min;
  } while (gameState.calledNumbers.includes(number) && gameState.calledNumbers.length < max - min + 1);
  
  return number;
}

// Call next number
function callNextNumber() {
  if (!gameState.gameActive) return;
  
  const number = generateRandomNumber(gameState.gameType);
  const display = getNumberDisplay(number, gameState.gameType);
  
  gameState.calledNumbers.push(number);
  gameState.currentNumber = number;
  
  // Broadcast to all players
  const message = JSON.stringify({
    type: "number_called",
    number: number,
    display: display,
    totalCalled: gameState.calledNumbers.length,
  });
  
  gameState.players.forEach(player => {
    if (player.socket.readyState === WebSocket.OPEN) {
      player.socket.send(message);
    }
  });
  
  console.log(`Called number: ${display}`);
}

// Start auto-calling numbers
function startAutoCall() {
  if (gameState.autoCallInterval) {
    clearInterval(gameState.autoCallInterval);
  }
  
  gameState.autoCallInterval = setInterval(() => {
    callNextNumber();
  }, 7000); // Call every 7 seconds
}

// Stop auto-calling
function stopAutoCall() {
  if (gameState.autoCallInterval) {
    clearInterval(gameState.autoCallInterval);
    gameState.autoCallInterval = null;
  }
}

// Start game
function startGame() {
  if (gameState.gameActive) return;
  
  gameState.gameActive = true;
  gameState.calledNumbers = [];
  gameState.currentNumber = null;
  
  // Broadcast game start
  const message = JSON.stringify({
    type: "game_started",
    message: "Game started! Numbers will be called automatically.",
  });
  
  broadcastToAll(message);
  
  // Start auto-calling after 3 seconds
  setTimeout(() => {
    startAutoCall();
  }, 3000);
  
  console.log("Game started");
}

// Stop game
function stopGame() {
  if (!gameState.gameActive) return;
  
  gameState.gameActive = false;
  stopAutoCall();
  
  // Broadcast game stop
  const message = JSON.stringify({
    type: "game_stopped",
    message: "Game stopped by admin.",
  });
  
  broadcastToAll(message);
  
  console.log("Game stopped");
}

// Reset game
function resetGame() {
  gameState.gameActive = false;
  gameState.calledNumbers = [];
  gameState.currentNumber = null;
  stopAutoCall();
  
  // Broadcast reset
  const message = JSON.stringify({
    type: "game_state",
    state: {
      gameActive: false,
      calledNumbers: [],
      currentNumber: null,
    },
  });
  
  broadcastToAll(message);
  
  console.log("Game reset");
}

// Broadcast message to all players
function broadcastToAll(message: string) {
  gameState.players.forEach(player => {
    if (player.socket.readyState === WebSocket.OPEN) {
      player.socket.send(message);
    }
  });
}

// Broadcast message to all except sender
function broadcastToOthers(senderId: string, message: string) {
  gameState.players.forEach(player => {
    if (player.id !== senderId && player.socket.readyState === WebSocket.OPEN) {
      player.socket.send(message);
    }
  });
}

// Update all players with current game state
function updateAllPlayers() {
  const stateMessage = JSON.stringify({
    type: "game_state",
    state: {
      gameActive: gameState.gameActive,
      calledNumbers: gameState.calledNumbers,
      currentNumber: gameState.currentNumber,
      players: gameState.players.map(p => ({
        id: p.id,
        name: p.name,
        phone: p.phone,
        stake: p.stake,
        balance: p.balance,
        winnings: p.winnings,
      })),
    },
  });
  
  broadcastToAll(stateMessage);
}

// Handle admin commands
function handleAdminCommand(command: string, playerId: string) {
  const player = gameState.players.find(p => p.id === playerId);
  if (!player || !player.isAdmin) {
    return JSON.stringify({
      type: "error",
      message: "Admin access required",
    });
  }
  
  switch (command) {
    case "start":
      startGame();
      return JSON.stringify({
        type: "success",
        message: "Game started",
      });
      
    case "stop":
      stopGame();
      return JSON.stringify({
        type: "success",
        message: "Game stopped",
      });
      
    case "call":
      callNextNumber();
      return JSON.stringify({
        type: "success",
        message: "Number called",
      });
      
    case "reset":
      resetGame();
      return JSON.stringify({
        type: "success",
        message: "Game reset",
      });
      
    default:
      return JSON.stringify({
        type: "error",
        message: "Unknown command",
      });
  }
}

// Handle WebSocket connections
function handleWebSocket(req: Request): Response {
  const { socket, response } = Deno.upgradeWebSocket(req);
  
  const playerId = generatePlayerId();
  let player: Player | null = null;
  
  socket.onopen = () => {
    console.log(`Player connected: ${playerId}`);
    
    // Send connection confirmation
    socket.send(JSON.stringify({
      type: "connected",
      playerId: playerId,
      message: "Connected to Assefa Digital Bingo Game",
    }));
    
    // Send current game state
    socket.send(JSON.stringify({
      type: "game_state",
      state: {
        gameActive: gameState.gameActive,
        calledNumbers: gameState.calledNumbers,
        currentNumber: gameState.currentNumber,
        players: gameState.players.map(p => ({
          id: p.id,
          name: p.name,
          phone: p.phone,
          stake: p.stake,
          balance: p.balance,
          winnings: p.winnings,
        })),
      },
    }));
  };
  
  socket.onmessage = (event) => {
    try {
      const message = JSON.parse(event.data);
      console.log(`Message from ${playerId}:`, message.type);
      
      switch (message.type) {
        case "register":
          // Register new player
          player = {
            id: playerId,
            name: message.playerName || "Guest",
            phone: message.playerPhone || "0000000000",
            stake: message.stake || 25,
            boardId: message.boardId || 1,
            gameType: message.gameType || "75ball",
            balance: message.stake || 25,
            winnings: 0,
            socket: socket,
            isAdmin: false,
          };
          
          gameState.players.push(player);
          
          // Update game type if needed
          if (message.gameType && message.gameType !== gameState.gameType) {
            gameState.gameType = message.gameType;
          }
          
          // Send registration confirmation
          socket.send(JSON.stringify({
            type: "registered",
            playerId: playerId,
            message: "Registration successful",
          }));
          
          // Update all players
          updateAllPlayers();
          break;
          
        case "claim_win":
          // Handle win claim
          if (!player) break;
          
          const winAmount = message.amount || 0;
          const winPattern = message.pattern || "unknown";
          
          // Broadcast win announcement to all players
          const winMessage = JSON.stringify({
            type: "winner_announced",
            winnerId: playerId,
            winnerName: player.name,
            pattern: winPattern,
            amount: winAmount,
            timestamp: Date.now(),
          });
          
          broadcastToAll(winMessage);
          
          console.log(`Win claimed by ${player.name}: ${winPattern} - ${winAmount} Birr`);
          
          // Automatically verify win (in real game, admin should verify)
          setTimeout(() => {
            player!.winnings += winAmount;
            player!.balance += winAmount;
            
            // Send verification to winner
            socket.send(JSON.stringify({
              type: "winner_verified",
              winnerId: playerId,
              verified: true,
              amount: winAmount,
              newBalance: player!.balance,
            }));
            
            // Update all players
            updateAllPlayers();
          }, 3000); // Simulate 3-second verification delay
          break;
          
        case "admin_login":
          // Handle admin login
          if (message.password === gameState.adminPassword) {
            if (player) {
              player.isAdmin = true;
            }
            
            socket.send(JSON.stringify({
              type: "admin_login_success",
              message: "Admin login successful",
            }));
            
            console.log(`Admin logged in: ${playerId}`);
          } else {
            socket.send(JSON.stringify({
              type: "admin_login_failed",
              message: "Incorrect password",
            }));
          }
          break;
          
        case "admin_command":
          // Handle admin commands
          const response = handleAdminCommand(message.command, playerId);
          socket.send(response);
          break;
          
        case "ping":
          // Respond to ping
          socket.send(JSON.stringify({
            type: "pong",
            timestamp: Date.now(),
          }));
          break;
      }
    } catch (error) {
      console.error("Error processing message:", error);
      socket.send(JSON.stringify({
        type: "error",
        message: "Invalid message format",
      }));
    }
  };
  
  socket.onclose = () => {
    console.log(`Player disconnected: ${playerId}`);
    
    // Remove player from list
    gameState.players = gameState.players.filter(p => p.id !== playerId);
    
    // Update remaining players
    updateAllPlayers();
  };
  
  socket.onerror = (error) => {
    console.error(`WebSocket error for ${playerId}:`, error);
  };
  
  return response;
}

// HTTP handler
async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  
  // Handle WebSocket upgrade
  if (req.headers.get("upgrade") === "websocket") {
    return handleWebSocket(req);
  }
  
  // Handle regular HTTP requests
  if (url.pathname === "/") {
    return new Response(
      JSON.stringify({
        status: "online",
        service: "Assefa Digital Bingo Game Server",
        version: "1.0.0",
        players: gameState.players.length,
        gameActive: gameState.gameActive,
        calledNumbers: gameState.calledNumbers.length,
        uptime: process.uptime(),
      }),
      {
        headers: { "Content-Type": "application/json" },
      }
    );
  }
  
  if (url.pathname === "/admin" && url.searchParams.get("password") === gameState.adminPassword) {
    return new Response(
      JSON.stringify({
        status: "admin",
        players: gameState.players.map(p => ({
          id: p.id,
          name: p.name,
          phone: p.phone,
          isAdmin: p.isAdmin,
          stake: p.stake,
          balance: p.balance,
        })),
        gameState: {
          active: gameState.gameActive,
          calledNumbers: gameState.calledNumbers,
          currentNumber: gameState.currentNumber,
          gameType: gameState.gameType,
        },
      }),
      {
        headers: { "Content-Type": "application/json" },
      }
    );
  }
  
  if (url.pathname === "/health") {
    return new Response("OK", { status: 200 });
  }
  
  // Return 404 for other routes
  return new Response("Not Found", { status: 404 });
}

// Start server
console.log("🚀 Assefa Digital Bingo Server starting on port 8080...");
console.log("🔐 Admin password: asse2123");
console.log("🔗 WebSocket endpoint: ws://localhost:8080");
console.log("📊 HTTP endpoint: http://localhost:8080");

serve(handler, { port: 8080 });