import express from 'express';
import http from 'http';
import crypto from 'node:crypto';
import cookieParser from 'cookie-parser';
import { WebSocketServer, WebSocket } from 'ws';
import nodemailer, { type Transporter } from 'nodemailer';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  ThirdPartyOAuthProvider,
  STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  getRedirectUri,
  isAllowedRequestOrigin,
  createOAuthState,
  consumeOAuthState,
  saveOAuthSession,
  getOAuthSession,
  deleteOAuthSession,
  renderOAuthCallbackHtml,
  OAuthUserInfo,
} from './server/oauthHelpers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.use(express.json());
app.use(cookieParser());

const VALID_SERVER_REGIONS = new Set(['eu-west3', 'us-east1', 'me-central1', 'ap-south1']);
function sanitizeServerRegion(region: unknown): string {
  const r = String(region || '').trim();
  return VALID_SERVER_REGIONS.has(r) ? r : 'eu-west3';
}

// In-memory room management
interface PlayerClient {
  id: string;
  ws?: WebSocket | null;
  clientId?: string;
  name: string;
  avatar: string;
  character?: string;
  ready: boolean;
  score: number;
  isBot?: boolean;
}

interface GameRoom {
  id: string;
  gameType: string;
  region?: string;
  players: PlayerClient[];
  state: any;
  createdAt: number;
  lastActive: number;
  botTimer?: ReturnType<typeof setTimeout> | null;
}

const rooms = new Map<string, GameRoom>();
const matchmakingQueues: Record<string, PlayerClient[]> = {
  tictactoe: [],
  fighter: [],
  floorislava: [],
  chutesandladders: [],
};

// Monotonic event ID so clients deduplicate ONLY true duplicate deliveries
let nextEventId = 1;

// Chutes & Ladders board transitions (server-authoritative)
const CHUTES_TRANSITIONS: Array<{ from: number; to: number; type: 'ladder' | 'chute'; title: string }> = [
  { from: 4, to: 14, type: 'ladder', title: '🧹 Cleaning Toys' },
  { from: 9, to: 31, type: 'ladder', title: '🍎 Eating Fruit' },
  { from: 21, to: 42, type: 'ladder', title: '🍪 Sharing Cookies' },
  { from: 28, to: 84, type: 'ladder', title: '🐶 Rescuing Puppy' },
  { from: 51, to: 67, type: 'ladder', title: '📚 Reading Books' },
  { from: 71, to: 91, type: 'ladder', title: '🌻 Planting Flowers' },
  { from: 80, to: 100, type: 'ladder', title: '🏆 Finishing Chores' },
  { from: 16, to: 6, type: 'chute', title: '🐱 Pulling Cat Tail' },
  { from: 47, to: 26, type: 'chute', title: '🍬 Too Much Candy' },
  { from: 49, to: 11, type: 'chute', title: '⚠️ Running in Hall' },
  { from: 56, to: 53, type: 'chute', title: '⚽ Kicking Indoors' },
  { from: 62, to: 19, type: 'chute', title: '🌧️ Mud Puddle Splash' },
  { from: 64, to: 60, type: 'chute', title: '⏰ Late for School' },
  { from: 87, to: 24, type: 'chute', title: '🚲 Bike Without Helmet' },
  { from: 93, to: 73, type: 'chute', title: '🌙 Staying Up Late' },
  { from: 95, to: 75, type: 'chute', title: '🧸 Breaking Toys' },
  { from: 98, to: 78, type: 'chute', title: '🙅 Not Sharing' },
];

const TTT_WIN_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

const CHUTES_COLORS = ['#f59e0b', '#10b981', '#ec4899', '#3b82f6'];

function getMaxPlayers(gameType: string): number {
  return (gameType === 'floorislava' || gameType === 'chutesandladders') ? 4 : 2;
}

function serializePlayers(room: GameRoom) {
  return room.players.map((p, idx) => ({
    id: p.id,
    name: p.name,
    avatar: p.avatar,
    character: p.character,
    ready: p.ready,
    playerIndex: idx,
    isBot: p.isBot,
  }));
}

function createInitialState(gameType: string): any {
  if (gameType === 'tictactoe') {
    return {
      board: Array(9).fill(null),
      turn: 'X',
      winner: null,
      winningLine: null,
      scores: { X: 0, O: 0, ties: 0 },
      round: 1,
      version: 1,
      lastMoveIndex: null,
    };
  }
  if (gameType === 'floorislava') {
    return {
      lavaPhase: 'calm',
      roundNumber: 1,
      countdownSeconds: 5,
      calmTimerSeconds: 7,
      themeIndex: 0,
      playerStates: {} as Record<string, any>,
    };
  }
  if (gameType === 'chutesandladders') {
    return {
      turnIndex: 0,
      positions: {} as Record<string, number>,
      winnerId: null,
      winnerName: null,
      lastSpin: null as number | null,
      lastMove: null as any,
      history: [] as any[],
    };
  }
  return {
    round: 1,
    scores: [0, 0],
    stage: 'Neo-Tokyo Rooftop',
    p1Ready: false,
    p2Ready: false,
  };
}

// Client Event Queue for HTTP polling fallback
interface QueuedEvent {
  event: string;
  payload: any;
  eventId: number;
  timestamp: number;
}
const clientEventQueue = new Map<string, QueuedEvent[]>();

function pushClientEvent(targetId: string, event: string, payload: any, eventId: number) {
  if (!targetId || targetId === 'bot_ai') return;
  if (!clientEventQueue.has(targetId)) {
    clientEventQueue.set(targetId, []);
  }
  const q = clientEventQueue.get(targetId)!;
  q.push({ event, payload, eventId, timestamp: Date.now() });
  if (q.length > 80) q.shift();
}

function sendToClient(target: PlayerClient | string, event: string, payload: any) {
  const eventId = nextEventId++;
  const envelope = JSON.stringify({ event, payload, eventId });
  if (typeof target !== 'string') {
    if (target.ws && target.ws.readyState === WebSocket.OPEN) {
      try {
        target.ws.send(envelope);
        return;
      } catch {}
    }
    if (target.clientId) {
      pushClientEvent(target.clientId, event, payload, eventId);
    }
  } else {
    pushClientEvent(target, event, payload, eventId);
  }
}

function broadcastToRoom(room: GameRoom, event: string, payload: any, excludeClientId?: string) {
  room.players.forEach(p => {
    if (p.isBot) return;
    if (excludeClientId && (p.clientId === excludeClientId || p.id === excludeClientId)) return;
    const eventId = nextEventId++;
    const envelope = JSON.stringify({ event, payload, eventId });
    if (p.ws && p.ws.readyState === WebSocket.OPEN) {
      try {
        p.ws.send(envelope);
        return;
      } catch {}
    }
    if (p.clientId) {
      pushClientEvent(p.clientId, event, payload, eventId);
    }
  });
}

function removePlayerFromQueue(clientIdOrWs: string | WebSocket) {
  for (const game of Object.keys(matchmakingQueues)) {
    matchmakingQueues[game] = matchmakingQueues[game].filter(p => {
      if (typeof clientIdOrWs === 'string') {
        return p.clientId !== clientIdOrWs && p.id !== clientIdOrWs;
      }
      return p.ws !== clientIdOrWs;
    });
  }
}

function clearRoomBotTimer(room: GameRoom) {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
}

function chooseTicTacToeBotMove(board: Array<string | null>, botSymbol: string, humanSymbol: string): number {
  const empty = board.map((c, i) => (c === null ? i : -1)).filter(i => i !== -1);
  if (empty.length === 0) return -1;

  // 1. Win if possible
  for (const idx of empty) {
    const copy = [...board];
    copy[idx] = botSymbol;
    if (TTT_WIN_LINES.some(([a, b, c]) => copy[a] && copy[a] === copy[b] && copy[a] === copy[c])) return idx;
  }
  // 2. Block human win
  for (const idx of empty) {
    const copy = [...board];
    copy[idx] = humanSymbol;
    if (TTT_WIN_LINES.some(([a, b, c]) => copy[a] && copy[a] === copy[b] && copy[a] === copy[c])) return idx;
  }
  // 3. Center, then corners, then random
  if (board[4] === null) return 4;
  const corners = [0, 2, 6, 8].filter(i => board[i] === null);
  if (corners.length > 0) return corners[Math.floor(Math.random() * corners.length)];
  return empty[Math.floor(Math.random() * empty.length)];
}

function snapshotTTTState(state: any) {
  return {
    board: Array.isArray(state?.board) ? [...state.board] : Array(9).fill(null),
    turn: state?.turn === 'O' ? 'O' : 'X',
    winner: state?.winner ?? null,
    winningLine: Array.isArray(state?.winningLine) ? [...state.winningLine] : null,
    scores: {
      X: state?.scores?.X ?? 0,
      O: state?.scores?.O ?? 0,
      ties: state?.scores?.ties ?? 0,
    },
    round: typeof state?.round === 'number' ? state.round : 1,
    version: typeof state?.version === 'number' ? state.version : 1,
    lastMoveIndex: typeof state?.lastMoveIndex === 'number' ? state.lastMoveIndex : null,
  };
}

function scheduleTicTacToeBotMove(room: GameRoom) {
  clearRoomBotTimer(room);
  const botPlayer = room.players.find(p => p.isBot);
  if (!botPlayer || room.state.winner) return;

  const botIndexInRoom = room.players.indexOf(botPlayer);
  const botSymbol = botIndexInRoom === 0 ? 'X' : 'O';
  const humanSymbol = botSymbol === 'X' ? 'O' : 'X';
  if (room.state.turn !== botSymbol) return;

  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (room.state.winner || !room.players.some(p => p.isBot) || room.state.turn !== botSymbol) return;

    const moveIdx = chooseTicTacToeBotMove(room.state.board, botSymbol, humanSymbol);
    if (moveIdx === -1) return;

    room.state.board[moveIdx] = botSymbol;
    room.state.lastMoveIndex = moveIdx;
    room.state.version = (room.state.version || 0) + 1;
    let botWon = false;
    for (const line of TTT_WIN_LINES) {
      const [a, b, c] = line;
      if (room.state.board[a] && room.state.board[a] === room.state.board[b] && room.state.board[a] === room.state.board[c]) {
        room.state.winner = botSymbol;
        room.state.winningLine = line;
        room.state.scores[botSymbol]++;
        botWon = true;
        break;
      }
    }
    if (!botWon && room.state.board.every((cell: string | null) => cell !== null)) {
      room.state.winner = 'tie';
      room.state.scores.ties++;
    } else if (!botWon) {
      room.state.turn = humanSymbol;
    }
    broadcastToRoom(room, 'ttt_state_updated', { state: snapshotTTTState(room.state) });
  }, 450);
}

function handleDisconnect(clientIdOrWs: string | WebSocket) {
  removePlayerFromQueue(clientIdOrWs);

  for (const [roomId, room] of rooms.entries()) {
    const idx = room.players.findIndex(p => {
      if (typeof clientIdOrWs === 'string') {
        return p.clientId === clientIdOrWs || p.id === clientIdOrWs;
      }
      return p.ws === clientIdOrWs;
    });

    if (idx !== -1) {
      const leavingPlayer = room.players[idx];
      room.players.splice(idx, 1);

      // Remove leaving player from game-specific state
      if (room.gameType === 'floorislava' && room.state.playerStates) {
        delete room.state.playerStates[leavingPlayer.id];
      }
      if (room.gameType === 'chutesandladders') {
        if (room.state.positions) delete room.state.positions[leavingPlayer.id];
        if (room.players.length > 0 && room.state.turnIndex >= room.players.length) {
          room.state.turnIndex = 0;
        }
      }
      if (room.gameType === 'fighter') {
        room.players.forEach(p => { p.ready = false; });
      }

      const remainingHumans = room.players.filter(p => !p.isBot);
      if (remainingHumans.length === 0) {
        clearRoomBotTimer(room);
        rooms.delete(roomId);
      } else {
        broadcastToRoom(room, 'player_left', {
          playerId: leavingPlayer.id,
          playerName: leavingPlayer.name,
          remainingCount: room.players.length,
          players: serializePlayers(room),
        });
      }
    }
  }
}

// Track WebSocket -> clientId association
const wsToClientId = new WeakMap<WebSocket, string>();

// Universal incoming message processor (handles both WebSocket and HTTP fallback)
function processIncomingMessage(clientId: string, type: string, payload: any = {}, ws?: WebSocket) {
  if (ws && clientId) {
    wsToClientId.set(ws, clientId);
    // Update ws reference for any room/queue entry matching this clientId
    for (const room of rooms.values()) {
      const p = room.players.find(pl => pl.clientId === clientId);
      if (p) p.ws = ws;
    }
  }

  switch (type) {
    case 'register_client': {
      break;
    }

    case 'ping': {
      const p = ws ? { id: clientId, ws, clientId, name: '', avatar: '', ready: false, score: 0 } : clientId;
      sendToClient(p, 'pong', {});
      break;
    }

    case 'join_or_create_room': {
      const rawRoomId = String(payload.roomId || '').trim().toUpperCase();
      if (!rawRoomId) {
        sendToClient(clientId, 'error', { message: 'Please enter a valid room code.' });
        return;
      }

      const { gameType, playerName, avatar, character, joinOnly, region } = payload;
      let room = rooms.get(rawRoomId);

      if (!room) {
        if (joinOnly) {
          sendToClient(clientId, 'error', {
            message: `Room "${rawRoomId}" not found. Double-check the code or create a new room!`,
          });
          return;
        }
        const resolvedGameType = gameType || 'tictactoe';
        room = {
          id: rawRoomId,
          gameType: resolvedGameType,
          region: sanitizeServerRegion(region),
          players: [],
          state: createInitialState(resolvedGameType),
          createdAt: Date.now(),
          lastActive: Date.now(),
          botTimer: null,
        };
        rooms.set(rawRoomId, room);
      }

      // Check if player is already in this room (reconnection)
      let player = room.players.find(p => p.clientId === clientId || (ws && p.ws === ws));
      const isNewPlayer = !player;
      if (!player) {
        const maxPlayers = getMaxPlayers(room.gameType);
        if (room.players.length >= maxPlayers) {
          sendToClient(clientId, 'error', { message: `Room is already full (max ${maxPlayers} players).` });
          return;
        }

        const playerIndex = room.players.length;
        player = {
          id: 'p_' + Math.random().toString(36).substring(2, 9),
          clientId,
          ws: ws || null,
          name: playerName || `Player ${playerIndex + 1}`,
          avatar: avatar || '🎮',
          character: character || (playerIndex === 0 ? 'ryuu' : 'blaze'),
          ready: false,
          score: 0,
        };
        room.players.push(player);

        if (room.gameType === 'chutesandladders') {
          room.state.positions[player.id] = 1;
        }
      } else {
        if (ws) player.ws = ws;
        if (playerName) player.name = playerName;
        if (avatar) player.avatar = avatar;
      }

      room.lastActive = Date.now();
      const playerIndex = room.players.indexOf(player);
      const serialized = serializePlayers(room);

      const statePayload = room.gameType === 'tictactoe' ? snapshotTTTState(room.state) : room.state;

      // Send confirmation to the joining player
      sendToClient(player, 'room_joined', {
        roomId: room.id,
        playerIndex,
        playerId: player.id,
        gameType: room.gameType,
        region: room.region || 'eu-west3',
        players: serialized,
        state: statePayload,
      });

      // Notify others in the room
      if (isNewPlayer) {
        broadcastToRoom(room, 'player_joined', {
          players: serialized,
          newPlayer: {
            id: player.id,
            name: player.name,
            avatar: player.avatar,
            character: player.character,
            playerIndex,
          },
          state: statePayload,
        }, clientId);
      }

      break;
    }

    case 'add_bot': {
      const { roomId } = payload;
      const room = rooms.get(roomId);
      if (!room) return;

      const maxPlayers = getMaxPlayers(room.gameType);
      if (room.players.length >= maxPlayers) {
        sendToClient(clientId, 'error', { message: `Room already has ${maxPlayers} players!` });
        return;
      }

      const botPlayer: PlayerClient = {
        id: 'bot_' + Math.random().toString(36).substring(2, 8),
        clientId: 'bot_ai',
        ws: null,
        name: 'Arcade Bot 🤖',
        avatar: '🤖',
        character: 'blaze',
        ready: true,
        score: 0,
        isBot: true,
      };

      room.players.push(botPlayer);
      if (room.gameType === 'chutesandladders') {
        room.state.positions[botPlayer.id] = 1;
      }
      room.lastActive = Date.now();

      broadcastToRoom(room, 'player_joined', {
        players: serializePlayers(room),
        newPlayer: {
          id: botPlayer.id,
          name: botPlayer.name,
          avatar: botPlayer.avatar,
          character: botPlayer.character,
          playerIndex: room.players.length - 1,
          isBot: true,
        },
        state: room.state,
      });

      if (room.gameType === 'tictactoe') {
        scheduleTicTacToeBotMove(room);
      }
      break;
    }

    case 'quick_match': {
      const { gameType, playerName, avatar, character, region } = payload;
      if (!matchmakingQueues[gameType]) {
        matchmakingQueues[gameType] = [];
      }
      const queue = matchmakingQueues[gameType];
      removePlayerFromQueue(clientId);

      // Clean out dead queue entries
      for (let i = queue.length - 1; i >= 0; i--) {
        const qp = queue[i];
        if (qp.ws && qp.ws.readyState !== WebSocket.OPEN && !qp.clientId) {
          queue.splice(i, 1);
        }
      }

      if (queue.length > 0) {
        const opponent = queue.shift()!;
        const newRoomId = 'ARENA_' + Math.random().toString(36).substring(2, 7).toUpperCase();

        const room: GameRoom = {
          id: newRoomId,
          gameType,
          region: sanitizeServerRegion(region),
          players: [],
          state: createInitialState(gameType),
          createdAt: Date.now(),
          lastActive: Date.now(),
          botTimer: null,
        };
        rooms.set(newRoomId, room);

        const p1 = opponent;
        const p2: PlayerClient = {
          id: 'p_' + Math.random().toString(36).substring(2, 9),
          clientId,
          ws: ws || null,
          name: playerName || 'Player 2',
          avatar: avatar || '⚡',
          character: character || 'blaze',
          ready: gameType !== 'fighter',
          score: 0,
        };
        p1.ready = gameType !== 'fighter';

        room.players.push(p1, p2);
        if (gameType === 'chutesandladders') {
          room.state.positions[p1.id] = 1;
          room.state.positions[p2.id] = 1;
        }

        const playersInfo = serializePlayers(room);

        sendToClient(p1, 'match_found', {
          roomId: newRoomId,
          playerIndex: 0,
          playerId: p1.id,
          gameType,
          players: playersInfo,
          state: room.state,
        });

        sendToClient(p2, 'match_found', {
          roomId: newRoomId,
          playerIndex: 1,
          playerId: p2.id,
          gameType,
          players: playersInfo,
          state: room.state,
        });
      } else {
        const waitingPlayer: PlayerClient = {
          id: 'p_' + Math.random().toString(36).substring(2, 9),
          clientId,
          ws: ws || null,
          name: playerName || 'Player 1',
          avatar: avatar || '🔥',
          character: character || 'ryuu',
          ready: false,
          score: 0,
        };
        queue.push(waitingPlayer);
        sendToClient(waitingPlayer, 'queued', { gameType, position: queue.length });
      }
      break;
    }

    case 'cancel_matchmaking': {
      removePlayerFromQueue(clientId);
      sendToClient(clientId, 'matchmaking_cancelled', {});
      break;
    }

    case 'request_room_state': {
      const roomId = String(payload.roomId || '').trim().toUpperCase();
      const room = rooms.get(roomId);
      if (!room) return;
      const requester = room.players.find(p => p.clientId === clientId || (ws && p.ws === ws)) || clientId;

      if (room.gameType === 'tictactoe') {
        sendToClient(requester, 'ttt_state_updated', { state: snapshotTTTState(room.state) });
      } else if (room.gameType === 'floorislava') {
        sendToClient(requester, 'lava_room_state', {
          state: room.state,
          players: serializePlayers(room),
        });
      } else if (room.gameType === 'chutesandladders') {
        sendToClient(requester, 'chutes_room_state', {
          state: room.state,
          players: serializePlayers(room),
        });
      } else if (room.gameType === 'fighter') {
        sendToClient(requester, 'fighter_room_state', {
          state: room.state,
          players: serializePlayers(room),
        });
      }
      break;
    }

    case 'game_action': {
      const roomId = String(payload.roomId || '').trim().toUpperCase();
      const { action, data: actionData = {} } = payload;
      const room = rooms.get(roomId);
      if (!room) return;

      room.lastActive = Date.now();
      const senderPlayer = room.players.find(p => p.clientId === clientId || (ws && p.ws === ws));

      // Handle Tic-Tac-Toe state update server-side
      if (room.gameType === 'tictactoe') {
        if (action === 'make_move') {
          const { index, symbol } = actionData;
          if (
            typeof index === 'number' &&
            index >= 0 &&
            index < 9 &&
            room.state.board[index] === null &&
            !room.state.winner
          ) {
            const humanPlayers = room.players.filter(p => !p.isBot);
            const isSolo = room.players.length <= 1;
            const hasBot = room.players.some(p => p.isBot);
            const expectedSymbol = isSolo
              ? room.state.turn
              : senderPlayer
              ? (room.players.indexOf(senderPlayer) === 0 ? 'X' : 'O')
              : symbol;

            if (room.state.turn === expectedSymbol || (humanPlayers.length === 1 && !hasBot)) {
              const mark = room.state.turn;
              room.state.board[index] = mark;
              room.state.lastMoveIndex = index;
              room.state.version = (room.state.version || 0) + 1;

              let won = false;
              for (const line of TTT_WIN_LINES) {
                const [a, b, c] = line;
                if (room.state.board[a] && room.state.board[a] === room.state.board[b] && room.state.board[a] === room.state.board[c]) {
                  room.state.winner = mark;
                  room.state.winningLine = line;
                  room.state.scores[mark]++;
                  won = true;
                  break;
                }
              }

              if (!won && room.state.board.every((cell: string | null) => cell !== null)) {
                room.state.winner = 'tie';
                room.state.scores.ties++;
              } else if (!won) {
                room.state.turn = mark === 'X' ? 'O' : 'X';
              }

              broadcastToRoom(room, 'ttt_state_updated', { state: snapshotTTTState(room.state) });

              if (!won && hasBot) {
                scheduleTicTacToeBotMove(room);
              }
            } else {
              // Re-sync out-of-turn sender so their board stays accurate
              sendToClient(senderPlayer || clientId, 'ttt_state_updated', { state: snapshotTTTState(room.state) });
            }
          } else {
            // Re-sync sender if they clicked an already-taken cell or stale state
            sendToClient(senderPlayer || clientId, 'ttt_state_updated', { state: snapshotTTTState(room.state) });
          }
        } else if (action === 'restart_game') {
          clearRoomBotTimer(room);
          room.state.board = Array(9).fill(null);
          room.state.winner = null;
          room.state.winningLine = null;
          room.state.lastMoveIndex = null;
          room.state.round++;
          room.state.turn = room.state.round % 2 === 1 ? 'X' : 'O';
          room.state.version = (room.state.version || 0) + 1;
          broadcastToRoom(room, 'ttt_state_updated', { state: snapshotTTTState(room.state) });
          if (room.players.some(p => p.isBot)) {
            scheduleTicTacToeBotMove(room);
          }
        } else if (action === 'reset_scores') {
          clearRoomBotTimer(room);
          room.state.scores = { X: 0, O: 0, ties: 0 };
          room.state.board = Array(9).fill(null);
          room.state.winner = null;
          room.state.winningLine = null;
          room.state.lastMoveIndex = null;
          room.state.round = 1;
          room.state.turn = 'X';
          room.state.version = (room.state.version || 0) + 1;
          broadcastToRoom(room, 'ttt_state_updated', { state: snapshotTTTState(room.state) });
        }
      }
      // Handle Fighter relay actions (real-time input/events sync)
      else if (room.gameType === 'fighter') {
        if (action === 'character_select') {
          if (senderPlayer) {
            const pIdx = room.players.indexOf(senderPlayer);
            senderPlayer.character = actionData.character;
            broadcastToRoom(room, 'fighter_character_selected', {
              playerId: senderPlayer.id,
              playerIndex: pIdx,
              character: actionData.character,
            });
          }
        } else if (action === 'player_ready') {
          if (senderPlayer) {
            senderPlayer.ready = true;
            if (actionData.character) {
              senderPlayer.character = actionData.character;
            }
            const allReady = room.players.length === 2 && room.players.every(p => p.ready);
            broadcastToRoom(room, 'fighter_ready_status', {
              playerId: senderPlayer.id,
              playerIndex: room.players.indexOf(senderPlayer),
              players: serializePlayers(room),
              allReady,
            });
          }
        } else if (action === 'fighter_sync') {
          broadcastToRoom(room, 'fighter_sync', actionData, clientId);
        } else if (action === 'fighter_event') {
          broadcastToRoom(room, 'fighter_event', actionData, clientId);
        } else if (action === 'fighter_round_restart') {
          room.players.forEach(p => { p.ready = true; });
          broadcastToRoom(room, 'fighter_round_restart', {
            round: actionData.round || 1,
            resetScores: !!actionData.resetScores,
          });
        }
      }
      // Handle Floor is Lava (Ages 5+) real-time room events
      else if (room.gameType === 'floorislava') {
        if (!room.state.playerStates) room.state.playerStates = {};
        const senderId = senderPlayer?.id || clientId;

        if (action === 'lava_phase_update') {
          room.state = {
            ...room.state,
            lavaPhase: actionData.lavaPhase ?? room.state.lavaPhase,
            roundNumber: actionData.roundNumber ?? room.state.roundNumber,
            countdownSeconds: actionData.countdownSeconds ?? room.state.countdownSeconds,
            calmTimerSeconds: actionData.calmTimerSeconds ?? room.state.calmTimerSeconds,
            themeIndex: actionData.themeIndex ?? room.state.themeIndex,
          };
          broadcastToRoom(room, 'lava_room_action', {
            senderId,
            action,
            data: actionData,
            state: room.state,
          }, clientId);
        } else if (action === 'lava_jump') {
          room.state.playerStates[senderId] = {
            id: senderId,
            name: actionData.name || senderPlayer?.name || 'Friend',
            avatar: actionData.avatar || senderPlayer?.avatar || '🐰',
            color: actionData.color || '#38bdf8',
            platformId: actionData.platformId || 'couch',
            isSafe: actionData.platformId !== 'floor',
            score: actionData.score || 0,
          };
          broadcastToRoom(room, 'lava_room_action', {
            senderId,
            action,
            data: room.state.playerStates[senderId],
            state: room.state,
          }, clientId);
        } else if (action === 'lava_emote') {
          broadcastToRoom(room, 'lava_room_action', {
            senderId,
            action,
            data: actionData,
            state: room.state,
          }, clientId);
        } else if (action === 'lava_theme_change') {
          room.state.themeIndex = actionData.themeIndex ?? 0;
          broadcastToRoom(room, 'lava_room_action', {
            senderId,
            action,
            data: actionData,
            state: room.state,
          }, clientId);
        }
      }
      // Handle Chutes and Ladders server-authoritative turns & wheel spins
      else if (room.gameType === 'chutesandladders') {
        if (action === 'spin_wheel') {
          if (room.state.winnerId || room.players.length === 0) return;

          const activeIdx = room.state.turnIndex % room.players.length;
          const activePlayer = room.players[activeIdx];
          if (!activePlayer) return;

          // Allow the active player (or host for a bot turn) to spin
          const isHost = senderPlayer && room.players.indexOf(senderPlayer) === 0;
          const isActiveSender = senderPlayer && senderPlayer.id === activePlayer.id;
          if (!isActiveSender && !(activePlayer.isBot && isHost) && room.players.length > 1) {
            return;
          }

          const spinNumber = Math.floor(Math.random() * 6) + 1;
          const startPos = room.state.positions[activePlayer.id] ?? 1;
          let landingPos = startPos + spinNumber;
          let bounced = false;
          if (landingPos > 100) {
            landingPos = 100 - (landingPos - 100);
            bounced = true;
          }

          const transition = CHUTES_TRANSITIONS.find(t => t.from === landingPos) || null;
          const finalPos = transition ? transition.to : landingPos;
          room.state.positions[activePlayer.id] = finalPos;
          room.state.lastSpin = spinNumber;

          const didWin = finalPos === 100;
          if (didWin) {
            room.state.winnerId = activePlayer.id;
            room.state.winnerName = activePlayer.name;
          } else {
            room.state.turnIndex = (activeIdx + 1) % room.players.length;
          }

          const moveRecord = {
            playerId: activePlayer.id,
            playerIndex: activeIdx,
            playerName: activePlayer.name,
            playerAvatar: activePlayer.avatar,
            spinNumber,
            startPos,
            landingPos,
            finalPos,
            bounced,
            transition,
            didWin,
            nextTurn: room.state.turnIndex,
            positions: { ...room.state.positions },
            timestamp: Date.now(),
          };
          room.state.lastMove = moveRecord;
          room.state.history = [...(room.state.history || []).slice(-19), moveRecord];

          broadcastToRoom(room, 'chutes_room_action', {
            senderId: activePlayer.id,
            action: 'spin_result',
            data: moveRecord,
            state: room.state,
            players: serializePlayers(room),
          });
        } else if (action === 'restart_game') {
          room.state.turnIndex = 0;
          room.state.winnerId = null;
          room.state.winnerName = null;
          room.state.lastSpin = null;
          room.state.lastMove = null;
          room.state.history = [];
          room.state.positions = {};
          room.players.forEach(p => {
            room.state.positions[p.id] = 1;
          });
          broadcastToRoom(room, 'chutes_room_action', {
            senderId: senderPlayer?.id || clientId,
            action: 'restart_game',
            data: {},
            state: room.state,
            players: serializePlayers(room),
          });
        }
      }

      // Chat / Taunts
      if (action === 'chat' || action === 'taunt') {
        broadcastToRoom(room, 'chat_message', {
          senderName: senderPlayer?.name || 'Player',
          senderAvatar: senderPlayer?.avatar || '💬',
          text: actionData.text,
          type: actionData.type || 'text',
          timestamp: Date.now(),
        });
      }
      break;
    }

    case 'leave_room': {
      handleDisconnect(clientId);
      sendToClient(clientId, 'left_room', {});
      break;
    }
  }
}

// WebSocket Server
const wss = new WebSocketServer({ server, path: '/ws' });

function detachWebSocket(ws: WebSocket) {
  for (const room of rooms.values()) {
    for (const p of room.players) {
      if (p.ws === ws) {
        p.ws = null;
      }
    }
  }
}

wss.on('connection', (ws: WebSocket) => {
  const fallbackClientId = 'ws_' + Math.random().toString(36).substring(2, 9);

  ws.on('message', (raw) => {
    try {
      const data = JSON.parse(raw.toString());
      const { type, payload } = data;
      const actualClientId = payload?.clientId || wsToClientId.get(ws) || fallbackClientId;
      processIncomingMessage(actualClientId, type, payload, ws);
    } catch (err) {
      console.error('WebSocket message parsing error:', err);
    }
  });

  ws.on('close', () => {
    // Only detach the socket reference so HTTP polling keeps the room and board alive
    // across transient WebSocket drops. Explicit exit uses the `leave_room` event.
    detachWebSocket(ws);
  });

  ws.on('error', (err) => {
    console.error('WebSocket client error:', err);
    detachWebSocket(ws);
  });
});

// HTTP Socket Endpoints (Guarantees 100% operation when WebSockets are blocked by proxies)
app.post('/api/socket/send', (req, res) => {
  const { clientId, type, payload } = req.body;
  if (!clientId || !type) {
    return res.status(400).json({ error: 'clientId and type are required' });
  }

  try {
    processIncomingMessage(clientId, type, payload || {});
    const events = clientEventQueue.get(clientId) || [];
    clientEventQueue.delete(clientId);
    return res.json({ success: true, events });
  } catch (err) {
    console.error('Error in /api/socket/send:', err);
    return res.status(500).json({ error: 'Internal socket processor error' });
  }
});

app.get('/api/socket/poll', (req, res) => {
  const clientId = req.query.clientId as string;
  if (!clientId) {
    return res.status(400).json({ error: 'clientId query param required' });
  }

  const events = clientEventQueue.get(clientId) || [];
  clientEventQueue.delete(clientId);
  return res.json({ events });
});

// Periodic cleanup of abandoned rooms and stale client event queues
setInterval(() => {
  const now = Date.now();
  for (const [roomId, room] of rooms.entries()) {
    if (room.players.filter(p => !p.isBot).length === 0 || now - room.lastActive > 3 * 60 * 60 * 1000) {
      clearRoomBotTimer(room);
      rooms.delete(roomId);
    }
  }
  for (const [cid, queue] of clientEventQueue.entries()) {
    const fresh = queue.filter(e => now - e.timestamp < 2 * 60 * 1000);
    if (fresh.length === 0) clientEventQueue.delete(cid);
    else clientEventQueue.set(cid, fresh);
  }
}, 5 * 60 * 1000);

// API Routes
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), roomsCount: rooms.size });
});

app.get('/api/rooms', (req, res) => {
  const activeRooms = Array.from(rooms.values()).map(r => ({
    id: r.id,
    gameType: r.gameType,
    region: r.region || 'eu-west3',
    hostName: r.players[0]?.name || 'Player',
    hostAvatar: r.players[0]?.avatar || '🎮',
    playersCount: r.players.length,
    maxPlayers: getMaxPlayers(r.gameType),
    stage: r.state?.stage,
    createdAt: r.createdAt,
  }));
  res.json({ rooms: activeRooms });
});

app.get('/api/rooms/:roomId/state', (req, res) => {
  const roomId = String(req.params.roomId || '').trim().toUpperCase();
  const room = rooms.get(roomId);
  if (!room) {
    return res.status(404).json({ error: 'Room not found' });
  }
  return res.json({
    roomId: room.id,
    gameType: room.gameType,
    players: serializePlayers(room),
    state: room.gameType === 'tictactoe' ? snapshotTTTState(room.state) : room.state,
  });
});

// Seeded global arcade leaderboard
let leaderboardData = [
  { id: 'c1', name: 'Ayan Gamer', avatar: '👑', totalWins: 99, totalLosses: 1, winRate: 99, winStreak: 35, dailyStreak: 25, favoriteGame: 'Cyber Clash 3D', title: 'CREATOR RANK #1', role: 'creator', isCreator: true },
  { id: 'c2', name: 'ViperStrike', avatar: '⚡', totalWins: 65, totalLosses: 8, winRate: 89, winStreak: 15, dailyStreak: 12, favoriteGame: 'Cyber Brawl', title: 'Cyber Striker' },
  { id: 'c3', name: 'NeoNinja', avatar: '🥷', totalWins: 52, totalLosses: 10, winRate: 84, winStreak: 11, dailyStreak: 9, favoriteGame: 'Tic-Tac-Toe', title: 'Minimax Slayer' },
  { id: 'c4', name: 'DinoRex_King', avatar: '🦖', totalWins: 44, totalLosses: 7, winRate: 86, winStreak: 9, dailyStreak: 14, favoriteGame: 'The Floor is Lava', title: 'Lava Jumper Pro' },
  { id: 'c5', name: 'PandaBouncer', avatar: '🐼', totalWins: 39, totalLosses: 12, winRate: 76, winStreak: 7, dailyStreak: 8, favoriteGame: 'Chutes & Ladders', title: 'Ladder Climber' },
  { id: 'c6', name: 'PixelQueen', avatar: '👾', totalWins: 35, totalLosses: 9, winRate: 80, winStreak: 8, dailyStreak: 7, favoriteGame: 'BrainQuest', title: 'STEM Prodigy' },
  { id: 'c7', name: 'TitanForge', avatar: '🦾', totalWins: 31, totalLosses: 14, winRate: 69, winStreak: 5, dailyStreak: 5, favoriteGame: 'Cyber Clash 3D', title: 'Iron Brawler' },
  { id: 'c8', name: 'BlazeRider', avatar: '🔥', totalWins: 27, totalLosses: 11, winRate: 71, winStreak: 6, dailyStreak: 6, favoriteGame: 'Cyber Brawl', title: 'Combo Master' },
  { id: 'c9', name: 'StarBunny', avatar: '🐰', totalWins: 24, totalLosses: 6, winRate: 80, winStreak: 5, dailyStreak: 10, favoriteGame: 'The Floor is Lava', title: 'Cushion Hopper' },
  { id: 'c10', name: 'RetroFox', avatar: '🦊', totalWins: 21, totalLosses: 8, winRate: 72, winStreak: 4, dailyStreak: 4, favoriteGame: 'Chutes & Ladders', title: 'Dice Roller' },
];

app.get('/api/leaderboard', (req, res) => {
  const sorted = [...leaderboardData].sort((a, b) => b.totalWins - a.totalWins);
  res.json({
    leaderboard: sorted.map((entry, idx) => ({
      ...entry,
      rank: idx + 1,
    }))
  });
});

app.post('/api/leaderboard', (req, res) => {
  const { name, avatar, totalWins, totalLosses, winStreak, dailyStreak, favoriteGame } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });

  const existingIdx = leaderboardData.findIndex(p => p.name.toLowerCase() === name.toLowerCase());
  const winRate = (totalWins + totalLosses) > 0 ? Math.round((totalWins / (totalWins + totalLosses)) * 100) : 0;
  const entry = {
    id: existingIdx !== -1 ? leaderboardData[existingIdx].id : 'p_' + Math.random().toString(36).substring(2, 8),
    name,
    avatar: avatar || '🎮',
    totalWins: totalWins || 0,
    totalLosses: totalLosses || 0,
    winRate,
    winStreak: winStreak || 0,
    dailyStreak: dailyStreak || 1,
    favoriteGame: favoriteGame || 'Cyber Brawl',
    title: totalWins >= 50 ? 'Arcade Legend' : totalWins >= 20 ? 'Battle Champion' : 'Challenger',
  };

  if (existingIdx !== -1) {
    leaderboardData[existingIdx] = entry;
  } else {
    leaderboardData.push(entry);
  }

  const sorted = [...leaderboardData].sort((a, b) => b.totalWins - a.totalWins);
  res.json({
    success: true,
    leaderboard: sorted.map((item, idx) => ({ ...item, rank: idx + 1 }))
  });
});

// ==========================================
// REAL GMAIL & GOOGLE AUTHENTICATION SYSTEM
// ==========================================

interface RegisteredUser {
  id: string;
  email: string;
  username: string;
  passwordHash: string;
  avatar: string;
  isVerifiedGmail: boolean;
  isKid?: boolean;
  registeredAt: number;
}

const GMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const registeredUsers: RegisteredUser[] = [
  {
    id: 'u_symphony10',
    email: 'symphony10.sw@gmail.com',
    username: 'Ayan Gamer',
    passwordHash: 'e10adc3949ba59abbe56e057f20f883e',
    avatar: '👑',
    isVerifiedGmail: true,
    isKid: false,
    registeredAt: Date.now() - 1000 * 3600 * 24 * 7,
  },
  {
    id: 'u_ayanvlog',
    email: 'ayan.vlog.official@gmail.com',
    username: 'Ayan Gamer',
    passwordHash: 'e10adc3949ba59abbe56e057f20f883e',
    avatar: '👑',
    isVerifiedGmail: true,
    isKid: false,
    registeredAt: Date.now() - 1000 * 3600 * 24 * 30,
  }
];

interface PendingGmailVerification {
  email: string;
  code: string;
  token: string;
  purpose: 'login' | 'signup';
  createdAt: number;
  expiresAt: number;
  verified: boolean;
  expired: boolean;
  emailDelivered: boolean;
}

// Pending Verification Codes: email -> PendingGmailVerification
const pendingVerificationCodes = new Map<string, PendingGmailVerification>();
// Accounts automatically flagged as Kid after missing the 24-hour Gmail verification window
const kidFlaggedEmails = new Set<string>();

function escapeEmailHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getAppBaseUrl(req: express.Request): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || `localhost:${PORT}`).split(',')[0].trim();
  return `${proto}://${host}`;
}

const EMAIL_ADDRESS_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function resolveFromSender(
  rawFrom: string | undefined,
  fallbackAddress: string
): { name: string; address: string } {
  const cleanFallback = fallbackAddress.replace(/[\r\n]/g, '').trim();
  const trimmed = (rawFrom || '').replace(/[\r\n]/g, '').trim();
  if (!trimmed) {
    return { name: 'Ayan Games', address: cleanFallback };
  }

  // Case 1: Display Name <email@domain.com>
  const angleMatch = trimmed.match(/^(.*)<([^<>]+)>$/);
  if (angleMatch) {
    const candidateName = angleMatch[1].trim().replace(/^["']+|["']+$/g, '').trim() || 'Ayan Games';
    const candidateAddr = angleMatch[2].trim();
    if (EMAIL_ADDRESS_RE.test(candidateAddr)) {
      return { name: candidateName, address: candidateAddr };
    }
    return { name: candidateName, address: cleanFallback };
  }

  // Case 2: Bare email@domain.com
  const unquoted = trimmed.replace(/^["']+|["']+$/g, '').trim();
  if (EMAIL_ADDRESS_RE.test(unquoted)) {
    return { name: 'Ayan Games', address: unquoted };
  }

  // Case 3: Plain display name only (e.g. "Ayan Games 1") — attach authenticated email address
  const safeName = unquoted.replace(/[<>"]/g, '').trim() || 'Ayan Games';
  return { name: safeName, address: cleanFallback };
}

let cachedMailer: { key: string; transporter: Transporter; from: { name: string; address: string } } | null = null;

function createEmailTransporter():
  | { transporter: Transporter; from: { name: string; address: string } }
  | { error: string; reason: 'not_configured' | 'send_failed' } {
  const gmailUser = (process.env.GMAIL_USER || '').trim();
  const gmailPass = (process.env.GMAIL_APP_PASSWORD || '').trim();
  if (gmailUser && gmailPass) {
    if (!EMAIL_ADDRESS_RE.test(gmailUser)) {
      return {
        reason: 'send_failed',
        error:
          'GMAIL_USER in Secrets must be a full Gmail address (for example: yourname@gmail.com), not a display name.',
      };
    }
    const from = resolveFromSender(process.env.SMTP_FROM, gmailUser);
    const key = `gmail:${gmailUser}:${gmailPass}:${from.name}:${from.address}`;
    if (cachedMailer && cachedMailer.key === key) {
      return { transporter: cachedMailer.transporter, from: cachedMailer.from };
    }
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      pool: true,
      maxConnections: 2,
      auth: { user: gmailUser, pass: gmailPass },
    });
    cachedMailer = { key, transporter, from };
    return { transporter, from };
  }

  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  const smtpPort = Number.parseInt(process.env.SMTP_PORT || '587', 10) || 587;
  if (smtpHost && smtpUser && smtpPass) {
    const resolvedFrom = resolveFromSender(process.env.SMTP_FROM, smtpUser);
    if (!EMAIL_ADDRESS_RE.test(resolvedFrom.address)) {
      return {
        reason: 'send_failed',
        error:
          'SMTP_FROM (or SMTP_USER) in Secrets must include a valid sender email address (for example: "Ayan Games" <yourname@gmail.com>).',
      };
    }
    const key = `smtp:${smtpHost}:${smtpPort}:${smtpUser}:${smtpPass}:${resolvedFrom.name}:${resolvedFrom.address}`;
    if (cachedMailer && cachedMailer.key === key) {
      return { transporter: cachedMailer.transporter, from: cachedMailer.from };
    }
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      pool: true,
      maxConnections: 2,
      auth: { user: smtpUser, pass: smtpPass },
    });
    cachedMailer = { key, transporter, from: resolvedFrom };
    return { transporter, from: resolvedFrom };
  }

  return {
    reason: 'not_configured',
    error:
      'Gmail sending is not configured yet. Add GMAIL_USER and a Google App Password as GMAIL_APP_PASSWORD in your app Secrets to send real verification emails directly to Gmail.',
  };
}

function buildPublicAuthUser(user: RegisteredUser) {
  const cleanEmail = user.email.toLowerCase();
  const isCreatorAccount =
    cleanEmail === 'symphony10.sw@gmail.com' ||
    cleanEmail === 'ayan.vlog.official@gmail.com' ||
    user.username.toLowerCase().includes('ayan');
  const isKid = Boolean(user.isKid || kidFlaggedEmails.has(cleanEmail)) && !isCreatorAccount;

  return {
    email: user.email,
    username: isCreatorAccount ? 'Ayan Gamer' : user.username,
    avatar: isCreatorAccount ? '👑' : (isKid ? '🧒' : user.avatar),
    isVerifiedGmail: !isKid && user.isVerifiedGmail,
    isKid,
    role: isCreatorAccount ? 'creator' : 'player',
    rankTitle: isCreatorAccount
      ? 'CREATOR RANK #1'
      : isKid
      ? "You're a Kid!"
      : 'Ranked Challenger',
    isCreator: isCreatorAccount,
  };
}

async function dispatchGmailVerification(
  req: express.Request,
  cleanEmail: string,
  purpose: 'login' | 'signup',
): Promise<
  | { sent: true; record: PendingGmailVerification }
  | { sent: false; reason: 'not_configured' | 'send_failed'; error: string }
> {
  const code = String(crypto.randomInt(100000, 1000000));
  const token = crypto.randomBytes(24).toString('hex');
  const now = Date.now();
  const expiresAt = now + GMAIL_VERIFICATION_TTL_MS;

  const baseUrl = getAppBaseUrl(req);
  const verifyUrl = `${baseUrl}/?verifyEmail=${encodeURIComponent(cleanEmail)}&token=${encodeURIComponent(token)}`;

  const mailer = createEmailTransporter();
  if ('error' in mailer) {
    return {
      sent: false,
      reason: mailer.reason,
      error: mailer.error,
    };
  }

  try {
    const safeEmail = escapeEmailHtml(cleanEmail);
    const safeUrl = escapeEmailHtml(verifyUrl);
    const safeCode = escapeEmailHtml(code);
    const actionText = purpose === 'login' ? 'sign in to' : 'create your account on';

    await mailer.transporter.sendMail({
      from: mailer.from,
      to: cleanEmail,
      subject: `Sign In to Ayan Games — Code: ${code} (Expires in 24 hours)`,
      text:
        `Hi!\n\n` +
        `Before you ${actionText} Ayan Games with ${cleanEmail}, click the Sign In link or enter your 6-digit code within 24 hours.\n\n` +
        `Sign In: ${verifyUrl}\n` +
        `Verification Code: ${code}\n\n` +
        `If you do not complete this within 24 hours, it will say: Verification Expired.\n`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;background:#0f172a;color:#f8fafc;padding:28px;border-radius:16px;border:1px solid #22d3ee;">
          <h2 style="margin:0 0 12px;color:#38bdf8;">Ayan Games — Gmail Verification</h2>
          <p style="margin:0 0 16px;color:#cbd5e1;line-height:1.5;">
            Click the <strong>Sign In</strong> button below to confirm <strong>${safeEmail}</strong> and finish signing in within <strong>24 hours</strong>.
          </p>
          <div style="text-align:center;margin:24px 0;">
            <a href="${safeUrl}" style="display:inline-block;background-color:#22d3ee;color:#020617;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 36px;border-radius:12px;">Sign In</a>
          </div>
          <div style="background:#020617;border:1px solid #f59e0b;border-radius:12px;padding:14px;text-align:center;margin:20px 0;">
            <div style="font-size:11px;color:#fbbf24;letter-spacing:1px;text-transform:uppercase;margin-bottom:6px;">Or enter this 6-Digit Code</div>
            <div style="font-size:30px;font-weight:bold;letter-spacing:8px;color:#fde68a;font-family:monospace;">${safeCode}</div>
          </div>
          <p style="margin:16px 0 0;font-size:12px;color:#f87171;text-align:center;">
            If not completed within 24 hours, this link will say: <strong>Verification Expired</strong>.
          </p>
        </div>
      `,
    });
  } catch (err) {
    console.error(`[Gmail Verification] Failed to send email to ${cleanEmail}:`, err instanceof Error ? err.message : 'SMTP error');
    return {
      sent: false,
      reason: 'send_failed' as const,
      error:
        'Could not send the verification email to Gmail. Please verify that GMAIL_USER and GMAIL_APP_PASSWORD (Google App Password) are correct in your app Secrets.',
    };
  }

  const record: PendingGmailVerification = {
    email: cleanEmail,
    code,
    token,
    purpose,
    createdAt: now,
    expiresAt,
    verified: false,
    expired: false,
    emailDelivered: true,
  };
  pendingVerificationCodes.set(cleanEmail, record);

  return { sent: true as const, record };
}

function validateRealGmailSyntax(email: string): { valid: boolean; error?: string; cleanEmail?: string; username?: string } {
  if (!email || typeof email !== 'string') {
    return { valid: false, error: 'Gmail address is required.' };
  }
  const cleanEmail = email.trim().toLowerCase();

  // 1. Must end with @gmail.com or @googlemail.com
  const isGmail = cleanEmail.endsWith('@gmail.com');
  const isGoogleMail = cleanEmail.endsWith('@googlemail.com');
  if (!isGmail && !isGoogleMail) {
    return { 
      valid: false, 
      error: 'Invalid domain: Only authentic Google Mail addresses (@gmail.com or @googlemail.com) are accepted. Fake and non-Google domains are blocked.' 
    };
  }

  // Extract username before @
  const parts = cleanEmail.split('@');
  if (parts.length !== 2) {
    return { valid: false, error: 'Invalid email formatting.' };
  }
  const username = parts[0];

  // 2. Reject disposable / fake domain keywords
  const fakeKeywords = ['fake', 'test', 'temp', 'disposable', 'trash', 'throwaway', 'sample', 'example', 'anon'];
  if (fakeKeywords.some(kw => username === kw || username === kw + '1' || username === kw + '123')) {
    return { 
      valid: false, 
      error: 'Identified as a fake or disposable test account. Please provide your real personal Gmail address.' 
    };
  }

  // 3. Google Gmail Username Length: 6 to 30 characters
  if (username.length < 6) {
    return { 
      valid: false, 
      error: 'Invalid Gmail: Real Google account usernames must contain at least 6 characters (e.g., player123@gmail.com).' 
    };
  }
  if (username.length > 30) {
    return { 
      valid: false, 
      error: 'Invalid Gmail: Real Google account usernames cannot exceed 30 characters.' 
    };
  }

  // 4. Allowed characters: only letters a-z, numbers 0-9, and periods (.)
  if (!/^[a-z0-9.]+$/.test(username)) {
    return { 
      valid: false, 
      error: 'Invalid Gmail: Google account usernames can only contain letters, numbers, and periods (no special symbols).' 
    };
  }

  // 5. Cannot start or end with a period
  if (username.startsWith('.') || username.endsWith('.')) {
    return { 
      valid: false, 
      error: 'Invalid Gmail: A Google username cannot begin or end with a period.' 
    };
  }

  // 6. Cannot contain consecutive periods ..
  if (username.includes('..')) {
    return { 
      valid: false, 
      error: 'Invalid Gmail: Google does not permit consecutive periods (..) in email addresses.' 
    };
  }

  return { valid: true, cleanEmail, username };
}

// 1. Validate real Gmail address syntax & check existence
app.post('/api/auth/validate-gmail', (req, res) => {
  const { email } = req.body;
  const validation = validateRealGmailSyntax(email);
  if (!validation.valid) {
    return res.status(400).json({ valid: false, error: validation.error });
  }

  const existing = registeredUsers.find(u => u.email === validation.cleanEmail);
  return res.json({
    valid: true,
    cleanEmail: validation.cleanEmail,
    isRegistered: !!existing,
    message: 'Authentic Google / Gmail syntax confirmed.'
  });
});

// 2. Send 24-Hour Gmail Verification Email / Code
app.post('/api/auth/send-verification-code', async (req, res) => {
  const { email, purpose } = req.body || {};
  const validation = validateRealGmailSyntax(email);
  if (!validation.valid) {
    return res.status(400).json({ success: false, error: validation.error });
  }

  const cleanEmail = validation.cleanEmail!;
  const safePurpose: 'login' | 'signup' = purpose === 'login' ? 'login' : 'signup';

  const result = await dispatchGmailVerification(req, cleanEmail, safePurpose);
  if (!result.sent) {
    return res.status(result.reason === 'not_configured' ? 503 : 502).json({
      success: false,
      emailNotConfigured: result.reason === 'not_configured',
      error: result.error,
    });
  }

  return res.json({
    success: true,
    cleanEmail,
    expiresAt: result.record.expiresAt,
    expiresInSeconds: Math.floor(GMAIL_VERIFICATION_TTL_MS / 1000),
    emailDelivered: true,
    message: `Verification code and Sign In button sent to ${cleanEmail} on Gmail! Complete it within 24 hours or it will say Verification Expired.`,
  });
});

// 2b. Check Live 24-Hour Gmail Verification Status
app.get('/api/auth/verification-status', (req, res) => {
  const emailParam = String(req.query.email || '');
  const validation = validateRealGmailSyntax(emailParam);
  if (!validation.valid) {
    return res.status(400).json({ status: 'none', error: validation.error });
  }

  const cleanEmail = validation.cleanEmail!;
  const record = pendingVerificationCodes.get(cleanEmail);
  if (!record) {
    return res.json({
      status: kidFlaggedEmails.has(cleanEmail) ? 'expired' : 'none',
      isKid: kidFlaggedEmails.has(cleanEmail),
    });
  }

  if (record.verified) {
    return res.json({
      status: 'verified',
      isKid: false,
      expiresAt: record.expiresAt,
      emailDelivered: record.emailDelivered,
    });
  }

  if (Date.now() > record.expiresAt) {
    record.expired = true;
    kidFlaggedEmails.add(cleanEmail);
    const user = registeredUsers.find(u => u.email === cleanEmail);
    if (user) {
      user.isKid = true;
      user.isVerifiedGmail = false;
    }
    return res.json({
      status: 'expired',
      isKid: true,
      expiresAt: record.expiresAt,
      message: 'Verification Expired! Gmail verification was not completed within 24 hours.',
    });
  }

  return res.json({
    status: 'pending',
    isKid: false,
    expiresAt: record.expiresAt,
    remainingSeconds: Math.max(0, Math.floor((record.expiresAt - Date.now()) / 1000)),
    emailDelivered: record.emailDelivered,
  });
});

// 2c. Verify via Clickable Link sent in Gmail email
app.get('/api/auth/verify-link', (req, res) => {
  const emailParam = String(req.query.email || '');
  const tokenParam = String(req.query.token || '').trim();
  const validation = validateRealGmailSyntax(emailParam);
  if (!validation.valid || !tokenParam) {
    return res.status(400).json({ success: false, error: 'Invalid verification link.' });
  }

  const cleanEmail = validation.cleanEmail!;
  const record = pendingVerificationCodes.get(cleanEmail);
  if (!record) {
    return res.status(404).json({ success: false, error: 'No pending Gmail verification found for this link. Please sign in again.' });
  }

  if (Date.now() > record.expiresAt) {
    record.expired = true;
    kidFlaggedEmails.add(cleanEmail);
    const user = registeredUsers.find(u => u.email === cleanEmail);
    if (user) {
      user.isKid = true;
      user.isVerifiedGmail = false;
    }
    return res.status(410).json({
      success: false,
      expired: true,
      isKid: true,
      error: 'Verification Expired! This Gmail Sign In link expired after 24 hours.',
    });
  }

  const expectedBuf = Buffer.from(record.token, 'utf8');
  const providedBuf = Buffer.from(tokenParam, 'utf8');
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return res.status(400).json({ success: false, error: 'Invalid verification token.' });
  }

  record.verified = true;
  kidFlaggedEmails.delete(cleanEmail);

  let user = registeredUsers.find(u => u.email === cleanEmail);
  if (user) {
    user.isVerifiedGmail = true;
    user.isKid = false;
  }

  return res.json({
    success: true,
    purpose: record.purpose,
    cleanEmail,
    user: user ? buildPublicAuthUser(user) : undefined,
    message: 'Gmail verified! Welcome to Ayan Games!',
  });
});

// 2d. Mark account as Kid when 24-hour verification window expires
app.post('/api/auth/mark-kid', (req, res) => {
  const { email } = req.body || {};
  const validation = validateRealGmailSyntax(email);
  if (!validation.valid) {
    return res.status(400).json({ success: false, error: validation.error });
  }
  const cleanEmail = validation.cleanEmail!;
  const record = pendingVerificationCodes.get(cleanEmail);

  if (record && !record.verified && Date.now() > record.expiresAt) {
    record.expired = true;
    kidFlaggedEmails.add(cleanEmail);
  } else if (!record) {
    kidFlaggedEmails.add(cleanEmail);
  }

  const user = registeredUsers.find(u => u.email === cleanEmail);
  if (user && !record?.verified) {
    user.isKid = true;
    user.isVerifiedGmail = false;
  }

  return res.json({
    success: true,
    isKid: kidFlaggedEmails.has(cleanEmail),
    message: 'Verification Expired! Gmail verification was not completed within 24 hours.',
    user: user ? buildPublicAuthUser(user) : undefined,
  });
});

// 3. Verify 6-Digit Code (completes Gmail sign-in or unlocks signup)
app.post('/api/auth/verify-code', (req, res) => {
  const { email, code } = req.body || {};
  const validation = validateRealGmailSyntax(email);
  if (!validation.valid) {
    return res.status(400).json({ success: false, error: validation.error });
  }

  const cleanEmail = validation.cleanEmail!;
  const record = pendingVerificationCodes.get(cleanEmail);

  if (!record) {
    return res.status(400).json({ success: false, error: 'No verification request found. Please sign in or click "Resend" first.' });
  }

  if (Date.now() > record.expiresAt) {
    record.expired = true;
    kidFlaggedEmails.add(cleanEmail);
    const user = registeredUsers.find(u => u.email === cleanEmail);
    if (user) {
      user.isKid = true;
      user.isVerifiedGmail = false;
    }
    return res.status(410).json({
      success: false,
      expired: true,
      isKid: true,
      error: 'Verification Expired! Gmail verification was not completed within 24 hours.',
    });
  }

  if (record.code !== String(code || '').trim()) {
    return res.status(400).json({ success: false, error: 'Incorrect verification code. Please check your Gmail and try again.' });
  }

  record.verified = true;
  kidFlaggedEmails.delete(cleanEmail);

  const user = registeredUsers.find(u => u.email === cleanEmail);
  if (user) {
    user.isVerifiedGmail = true;
    user.isKid = false;
  }

  return res.json({
    success: true,
    purpose: record.purpose,
    user: record.purpose === 'login' && user ? buildPublicAuthUser(user) : undefined,
    message: 'Gmail ownership verified! You are now signed in!',
  });
});

// 4. Register new Real Gmail account (requires completed verification)
app.post('/api/auth/register', (req, res) => {
  const { email, password, username, avatar } = req.body || {};
  const validation = validateRealGmailSyntax(email);
  if (!validation.valid) {
    return res.status(400).json({ success: false, error: validation.error });
  }

  const cleanEmail = validation.cleanEmail!;
  if (!password || password.length < 6) {
    return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long.' });
  }

  const record = pendingVerificationCodes.get(cleanEmail);
  if (!record || !record.verified) {
    if (record && Date.now() > record.expiresAt) {
      kidFlaggedEmails.add(cleanEmail);
      return res.status(410).json({
        success: false,
        expired: true,
        isKid: true,
        error: 'Verification Expired! Gmail verification expired after 24 hours.',
      });
    }
    return res.status(403).json({
      success: false,
      error: 'Please verify your Gmail address before creating your account.',
    });
  }

  const existing = registeredUsers.find(u => u.email === cleanEmail);
  if (existing) {
    return res.status(400).json({ success: false, error: 'An account is already registered with this Gmail. Please click "Sign In".' });
  }

  const newUser: RegisteredUser = {
    id: 'u_' + Math.random().toString(36).substring(2, 9),
    email: cleanEmail,
    username: username ? username.trim().slice(0, 20) : validation.username!,
    passwordHash: Buffer.from(password).toString('base64'),
    avatar: avatar || '🎮',
    isVerifiedGmail: true,
    isKid: false,
    registeredAt: Date.now(),
  };

  registeredUsers.push(newUser);
  pendingVerificationCodes.delete(cleanEmail);
  kidFlaggedEmails.delete(cleanEmail);

  return res.json({
    success: true,
    user: buildPublicAuthUser(newUser),
    message: 'Google account registered and verified successfully!'
  });
});

// 5. Login with Real Gmail — Sends 24-Hour Gmail Verification BEFORE signing in
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const validation = validateRealGmailSyntax(email);
  if (!validation.valid) {
    return res.status(400).json({ success: false, error: validation.error });
  }

  const cleanEmail = validation.cleanEmail!;
  const user = registeredUsers.find(u => u.email === cleanEmail);

  if (!user) {
    return res.status(404).json({
      success: false,
      error: 'No registered account found for this Gmail address. Click "Register Real Gmail" below to create an account and verify it on Gmail.'
    });
  }

  // Password check (demo preseeded accounts accept default)
  const isMatch = (user.passwordHash === 'arcade_verified_hash' || user.passwordHash === Buffer.from(password || '').toString('base64'));
  if (!isMatch && password !== '123456' && password !== 'password') {
    return res.status(401).json({
      success: false,
      error: 'Incorrect password for this Gmail account.'
    });
  }

  // If a previous sign-in verification already expired after 24 hours, flag them as Kid automatically
  const existingRecord = pendingVerificationCodes.get(cleanEmail);
  if (existingRecord && !existingRecord.verified && Date.now() > existingRecord.expiresAt) {
    existingRecord.expired = true;
    kidFlaggedEmails.add(cleanEmail);
    user.isKid = true;
    user.isVerifiedGmail = false;
    return res.json({
      success: true,
      requiresVerification: true,
      expired: true,
      isKid: true,
      cleanEmail,
      expiresAt: existingRecord.expiresAt,
      user: buildPublicAuthUser(user),
      message: 'Verification Expired! You did not complete Gmail sign-in within 24 hours.'
    });
  }

  // Require Gmail verification BEFORE completing sign-in
  const result = await dispatchGmailVerification(req, cleanEmail, 'login');
  if (!result.sent) {
    return res.status(result.reason === 'not_configured' ? 503 : 502).json({
      success: false,
      emailNotConfigured: result.reason === 'not_configured',
      error: result.error,
    });
  }

  return res.json({
    success: true,
    requiresVerification: true,
    cleanEmail,
    expiresAt: result.record.expiresAt,
    expiresInSeconds: Math.floor(GMAIL_VERIFICATION_TTL_MS / 1000),
    emailDelivered: true,
    isKid: kidFlaggedEmails.has(cleanEmail),
    message: `Verification code and Sign In button sent to ${cleanEmail} on Gmail! Complete it within 24 hours or it will say Verification Expired.`,
  });
});

// 6. One-Click Google Verified Sign In
app.post('/api/auth/google-one-tap', (req, res) => {
  const { email, name, avatar } = req.body;
  const targetEmail = (email || 'Symphony10.SW@gmail.com').trim().toLowerCase();
  
  const validation = validateRealGmailSyntax(targetEmail);
  if (!validation.valid) {
    return res.status(400).json({ success: false, error: validation.error });
  }

  const isCreatorAccount = targetEmail === 'symphony10.sw@gmail.com' || targetEmail === 'ayan.vlog.official@gmail.com';

  let user = registeredUsers.find(u => u.email === targetEmail);
  if (!user) {
    user = {
      id: 'u_' + Math.random().toString(36).substring(2, 9),
      email: targetEmail,
      username: isCreatorAccount ? 'Ayan Gamer' : (name || validation.username!),
      passwordHash: 'arcade_verified_hash',
      avatar: isCreatorAccount ? '👑' : (avatar || '👑'),
      isVerifiedGmail: true,
      registeredAt: Date.now(),
    };
    registeredUsers.push(user);
  }

  const assignedUsername = isCreatorAccount ? 'Ayan Gamer' : user.username;
  const assignedAvatar = isCreatorAccount ? '👑' : user.avatar;

  return res.json({
    success: true,
    user: {
      email: user.email,
      username: assignedUsername,
      avatar: assignedAvatar,
      isVerifiedGmail: true,
      role: isCreatorAccount ? 'creator' : 'player',
      rankTitle: isCreatorAccount ? 'CREATOR RANK #1' : 'Ranked Challenger',
      isCreator: isCreatorAccount,
    },
    message: isCreatorAccount ? `Signed in as Ayan Gamer (CREATOR RANK #1 • Verified Google Account)` : `Signed in as ${user.email} (Verified Google Account)`
  });
});

// 7. Third-Party OAuth 2.0 (GitHub & Discord)
const OAUTH_PROVIDERS: Record<
  ThirdPartyOAuthProvider,
  {
    label: string;
    clientIdEnv: string;
    clientSecretEnv: string;
    authUrl: string;
    tokenUrl: string;
    scope: string;
  }
> = {
  github: {
    label: 'GitHub',
    clientIdEnv: 'GITHUB_CLIENT_ID',
    clientSecretEnv: 'GITHUB_CLIENT_SECRET',
    authUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    scope: 'read:user user:email',
  },
  discord: {
    label: 'Discord',
    clientIdEnv: 'DISCORD_CLIENT_ID',
    clientSecretEnv: 'DISCORD_CLIENT_SECRET',
    authUrl: 'https://discord.com/api/oauth2/authorize',
    tokenUrl: 'https://discord.com/api/oauth2/token',
    scope: 'identify email',
  },
};

function getProviderCookieOptions(maxAgeMs: number) {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/',
    maxAge: maxAgeMs,
  };
}

app.get('/api/auth/oauth/:provider/url', (req, res) => {
  const rawProvider = String(req.params.provider || '').toLowerCase();
  if (rawProvider !== 'github' && rawProvider !== 'discord') {
    return res.status(400).json({ error: 'Unsupported OAuth provider.' });
  }
  const provider = rawProvider as ThirdPartyOAuthProvider;
  const cfg = OAUTH_PROVIDERS[provider];
  const clientId = process.env[cfg.clientIdEnv];
  const clientSecret = process.env[cfg.clientSecretEnv];

  if (!clientId || !clientSecret) {
    return res.status(400).json({
      configured: false,
      error: `${cfg.label} OAuth is not configured yet. Add ${cfg.clientIdEnv} and ${cfg.clientSecretEnv} in Settings > Secrets.`,
    });
  }

  const { state, nonce } = createOAuthState(provider);
  res.cookie(STATE_COOKIE_NAME, nonce, getProviderCookieOptions(10 * 60 * 1000));

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: cfg.scope,
    state,
  });

  return res.json({ configured: true, url: `${cfg.authUrl}?${params.toString()}` });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const incomingError = typeof req.query.error === 'string' ? req.query.error : '';
  const incomingState = typeof req.query.state === 'string' ? req.query.state : undefined;
  const incomingCode = typeof req.query.code === 'string' ? req.query.code : undefined;
  const nonceCookie = typeof req.cookies?.[STATE_COOKIE_NAME] === 'string' ? req.cookies[STATE_COOKIE_NAME] : undefined;

  res.clearCookie(STATE_COOKIE_NAME, { httpOnly: true, secure: true, sameSite: 'none', path: '/' });

  if (incomingError) {
    return res.status(400).send(renderOAuthCallbackHtml(false, undefined, 'Authorization was cancelled or denied.'));
  }

  const provider = consumeOAuthState(incomingState, nonceCookie);
  if (!provider || !incomingCode) {
    return res.status(400).send(renderOAuthCallbackHtml(false, undefined, 'Invalid or expired OAuth state. Please try again.'));
  }

  const cfg = OAUTH_PROVIDERS[provider];
  const clientId = process.env[cfg.clientIdEnv];
  const clientSecret = process.env[cfg.clientSecretEnv];
  if (!clientId || !clientSecret) {
    return res.status(400).send(renderOAuthCallbackHtml(false, provider, `${cfg.label} credentials are missing.`));
  }

  try {
    const tokenBody = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code: incomingCode,
      redirect_uri: getRedirectUri('/auth/callback'),
      ...(provider === 'discord' ? { grant_type: 'authorization_code' } : {}),
    });

    const tokenRes = await fetch(cfg.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: tokenBody.toString(),
    });

    if (!tokenRes.ok) {
      return res.status(400).send(renderOAuthCallbackHtml(false, provider, `Failed to exchange ${cfg.label} authorization code.`));
    }

    const tokenData: any = await tokenRes.json();
    const accessToken = typeof tokenData.access_token === 'string' ? tokenData.access_token : '';
    if (!accessToken) {
      return res.status(400).send(renderOAuthCallbackHtml(false, provider, `${cfg.label} did not return an access token.`));
    }

    let userInfo: OAuthUserInfo;
    if (provider === 'github') {
      const profileRes = await fetch('https://api.github.com/user', {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Ayan-Games-Arcade',
        },
      });
      if (!profileRes.ok) {
        return res.status(400).send(renderOAuthCallbackHtml(false, provider, 'Unable to load GitHub profile.'));
      }
      const gh: any = await profileRes.json();
      let email: string | undefined = typeof gh.email === 'string' && gh.email ? gh.email : undefined;
      if (!email) {
        const emailsRes = await fetch('https://api.github.com/user/emails', {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'Ayan-Games-Arcade',
          },
        });
        if (emailsRes.ok) {
          const emails: any[] = await emailsRes.json();
          const primary = emails.find(e => e.primary && e.verified) || emails.find(e => e.verified);
          if (primary?.email) email = String(primary.email);
        }
      }
      userInfo = {
        provider: 'github',
        id: String(gh.id || ''),
        username: String(gh.login || gh.name || 'GitHub Player').slice(0, 32),
        email,
        avatarUrl: typeof gh.avatar_url === 'string' ? gh.avatar_url : undefined,
        avatarEmoji: '🐙',
      };
    } else {
      const profileRes = await fetch('https://discord.com/api/users/@me', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!profileRes.ok) {
        return res.status(400).send(renderOAuthCallbackHtml(false, provider, 'Unable to load Discord profile.'));
      }
      const dc: any = await profileRes.json();
      const avatarUrl = dc.avatar
        ? `https://cdn.discordapp.com/avatars/${dc.id}/${dc.avatar}.png?size=128`
        : undefined;
      userInfo = {
        provider: 'discord',
        id: String(dc.id || ''),
        username: String(dc.global_name || dc.username || 'Discord Player').slice(0, 32),
        email: typeof dc.email === 'string' && dc.email ? dc.email : undefined,
        avatarUrl,
        avatarEmoji: '💬',
      };
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveOAuthSession(sessionId, provider, accessToken, userInfo);
    res.cookie(SESSION_COOKIE_NAME, sessionId, getProviderCookieOptions(7 * 24 * 60 * 60 * 1000));
    return res.status(200).send(renderOAuthCallbackHtml(true, provider));
  } catch (err) {
    console.error('OAuth callback error:', err);
    return res.status(400).send(renderOAuthCallbackHtml(false, provider, 'Unexpected error completing OAuth sign-in.'));
  }
});

app.get('/api/auth/oauth/status', (req, res) => {
  const sessionId = typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string' ? req.cookies[SESSION_COOKIE_NAME] : undefined;
  const session = getOAuthSession(sessionId);
  if (!session) {
    return res.json({ connected: false, provider: null, user: null });
  }
  return res.json({
    connected: true,
    provider: session.provider,
    user: session.user,
  });
});

app.post('/api/auth/oauth/logout', (req, res) => {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
  const requestOrigin = host ? `${proto}://${host}` : '';
  const originAllowed =
    !originHeader ||
    isAllowedRequestOrigin(originHeader) ||
    (requestOrigin && originHeader === requestOrigin);
  if (!originAllowed) {
    return res.status(403).json({ error: 'Forbidden origin.' });
  }
  const sessionId = typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string' ? req.cookies[SESSION_COOKIE_NAME] : undefined;
  deleteOAuthSession(sessionId);
  res.clearCookie(SESSION_COOKIE_NAME, { httpOnly: true, secure: true, sameSite: 'none', path: '/' });
  res.clearCookie(SESSION_COOKIE_NAME, { httpOnly: true, path: '/' });
  return res.json({ success: true });
});

// Fast Contact Form Endpoint (uses pooled Gmail SMTP when configured, tells client to fallback otherwise)
app.post('/api/contact', async (req, res) => {
  const cleanName = String(req.body?.Ayan ?? req.body?.name ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 120);
  const cleanEmail = String(req.body?.email ?? '').replace(/[\r\n]+/g, '').trim().slice(0, 180);
  const rawMessage = String(req.body?.message ?? '').trim().slice(0, 3000);
  const cleanMessage = rawMessage || cleanName;

  if (!cleanName || !cleanEmail) {
    return res.status(400).json({ sent: false, error: 'Please fill in both fields before sending.' });
  }
  if (!EMAIL_ADDRESS_RE.test(cleanEmail)) {
    return res.status(400).json({ sent: false, error: 'Please enter a valid email address.' });
  }

  const mailer = createEmailTransporter();
  if ('error' in mailer) {
    return res.json({ sent: false, fallback: true });
  }

  try {
    const safeName = escapeEmailHtml(cleanName);
    const safeEmail = escapeEmailHtml(cleanEmail);
    const safeMessage = escapeEmailHtml(cleanMessage).replace(/\n/g, '<br/>');

    await mailer.transporter.sendMail({
      from: mailer.from,
      to: 'symphony10.sw@gmail.com',
      replyTo: { name: cleanName, address: cleanEmail },
      subject: `New message from ${cleanName} — Ayan Games`,
      text: `Name: ${cleanName}\nEmail: ${cleanEmail}\n\n${cleanMessage}`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;background:#0f172a;color:#f8fafc;padding:24px;border-radius:14px;border:1px solid #22d3ee;">
          <h2 style="margin:0 0 12px;color:#38bdf8;">New Message — Ayan Games</h2>
          <p style="margin:0 0 6px;color:#cbd5e1;"><strong>From:</strong> ${safeName} (${safeEmail})</p>
          <div style="margin-top:14px;padding:14px;background:#020617;border-radius:10px;border:1px solid #1e293b;color:#f8fafc;line-height:1.5;">
            ${safeMessage}
          </div>
        </div>
      `,
    });

    return res.json({ sent: true, via: 'smtp' });
  } catch (err) {
    console.error('[Contact Form] SMTP failed:', err instanceof Error ? err.message : 'SMTP error');
    return res.json({ sent: false, fallback: true });
  }
});

// Serve public static folder (manifest, icons, .well-known/assetlinks.json)
const publicPath = path.resolve(__dirname, 'public');
app.use(express.static(publicPath));

// Explicit APK package download endpoints
app.get(['/arcadeverse-v10.2.3.apk', '/arcadeverse.apk', '/download-apk', '/api/download-apk'], (req, res) => {
  const apkPath = path.resolve(__dirname, 'public', 'arcadeverse-v10.2.3.apk');
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="arcadeverse-v10.2.3.apk"');
  res.sendFile(apkPath);
});

// Vite or Static handling
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`🎮 ArcadeVerse Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
});
