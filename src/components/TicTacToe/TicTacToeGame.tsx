import React, { useState, useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import { RefreshCw, RotateCcw, Copy, Check, Users, Bot, User, Share2, Sparkles, Award } from 'lucide-react';
import { BoardCell, TTTState, AIDifficulty, RoomPlayer, ChatMessage, UserProfile } from '../../types';
import { sound } from '../../services/audio';
import { socket } from '../../services/socket';
import { RATE_LIMIT_WAIT_MS, parseResponseSafe } from '../../lib/http';
import { ChatAndTaunts } from '../ChatAndTaunts';

interface TicTacToeProps {
  userProfile: UserProfile;
  onUpdateStats: (type: 'ttt', won: boolean, tie?: boolean) => void;
  onlineRoomId?: string | null;
  onlinePlayerIndex?: number;
  onlinePlayers?: RoomPlayer[];
  initialOnlineState?: TTTState | null;
  onExitOnline?: () => void;
}

const WINNING_COMBOS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], // Rows
  [0, 3, 6], [1, 4, 7], [2, 5, 8], // Columns
  [0, 4, 8], [2, 4, 6]             // Diagonals
];

export const TicTacToeGame: React.FC<TicTacToeProps> = ({
  userProfile,
  onUpdateStats,
  onlineRoomId = null,
  onlinePlayerIndex = 0,
  onlinePlayers = [],
  initialOnlineState = null,
  onExitOnline,
}) => {
  const isOnline = !!onlineRoomId;

  // Local / AI / Synced Online Game State
  const [mode, setMode] = useState<'ai' | 'local'>(isOnline ? 'local' : 'ai');
  const [aiDifficulty, setAiDifficulty] = useState<AIDifficulty>('medium');
  const [playerSymbol, setPlayerSymbol] = useState<'X' | 'O'>('X');
  const [board, setBoard] = useState<BoardCell[]>(() =>
    isOnline && initialOnlineState?.board?.length === 9
      ? [...initialOnlineState.board]
      : Array(9).fill(null)
  );
  const [turn, setTurn] = useState<'X' | 'O'>(() =>
    isOnline && initialOnlineState?.turn ? initialOnlineState.turn : 'X'
  );
  const [winner, setWinner] = useState<'X' | 'O' | 'tie' | null>(() =>
    isOnline && initialOnlineState ? (initialOnlineState.winner ?? null) : null
  );
  const [winningLine, setWinningLine] = useState<number[] | null>(() =>
    isOnline && initialOnlineState?.winningLine ? [...initialOnlineState.winningLine] : null
  );
  const [scores, setScores] = useState(() =>
    isOnline && initialOnlineState?.scores
      ? { ...initialOnlineState.scores }
      : { X: 0, O: 0, ties: 0 }
  );
  const [round, setRound] = useState(() =>
    isOnline && typeof initialOnlineState?.round === 'number' ? initialOnlineState.round : 1
  );
  const [lastMoveIndex, setLastMoveIndex] = useState<number | null>(() =>
    isOnline && typeof initialOnlineState?.lastMoveIndex === 'number'
      ? initialOnlineState.lastMoveIndex
      : null
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [onlineMessages, setOnlineMessages] = useState<ChatMessage[]>([]);

  const onUpdateStatsRef = useRef(onUpdateStats);
  onUpdateStatsRef.current = onUpdateStats;
  const onlinePlayerIndexRef = useRef(onlinePlayerIndex);
  onlinePlayerIndexRef.current = onlinePlayerIndex;
  const lastScoredRoundRef = useRef<number | null>(null);
  const lastBoardSignatureRef = useRef<string>('');
  const lastVersionRef = useRef<number>(
    isOnline && typeof initialOnlineState?.version === 'number' ? initialOnlineState.version : 0
  );

  // Authoritative state applier — strictly prevents stale/empty snapshots from wiping moves
  const applyAuthoritativeState = useRef((st: TTTState | null | undefined) => {
    if (!st || !Array.isArray(st.board) || st.board.length !== 9) return;

    if (typeof st.version === 'number' && st.version < lastVersionRef.current) {
      return;
    }
    if (typeof st.version === 'number') {
      lastVersionRef.current = st.version;
    }

    const cleanBoard: BoardCell[] = st.board.map(cell =>
      cell === 'X' || cell === 'O' ? cell : null
    );
    const sig = `${st.round}:${cleanBoard.join(',')}:${st.turn}:${st.winner || ''}`;
    const isNewMove = sig !== lastBoardSignatureRef.current;
    lastBoardSignatureRef.current = sig;

    setBoard(cleanBoard);
    setTurn(st.turn === 'O' ? 'O' : 'X');
    setWinner(st.winner ?? null);
    setWinningLine(Array.isArray(st.winningLine) ? [...st.winningLine] : null);
    setScores({
      X: st.scores?.X ?? 0,
      O: st.scores?.O ?? 0,
      ties: st.scores?.ties ?? 0,
    });
    setRound(typeof st.round === 'number' ? st.round : 1);
    setLastMoveIndex(typeof st.lastMoveIndex === 'number' ? st.lastMoveIndex : null);

    if (st.winner) {
      if (lastScoredRoundRef.current !== st.round) {
        lastScoredRoundRef.current = st.round;
        if (st.winner !== 'tie') {
          sound.playWin();
          confetti({ particleCount: 75, spread: 65, origin: { y: 0.6 } });
          const mySym = onlinePlayerIndexRef.current === 0 ? 'X' : 'O';
          onUpdateStatsRef.current('ttt', st.winner === mySym, false);
        } else {
          sound.playBlock();
          onUpdateStatsRef.current('ttt', false, true);
        }
      }
    } else if (isNewMove && cleanBoard.some(c => c !== null)) {
      sound.playMove();
    }
  });

  const rateLimitUntilRef = useRef<number>(0);

  // Sync latest board via direct HTTP endpoint (immune to dropped WS frames)
  const fetchLatestRoomState = useRef(async (roomId: string) => {
    if (Date.now() < rateLimitUntilRef.current) return;
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/state`, {
        cache: 'no-store',
      });
      const parsed = await parseResponseSafe(res);
      if (parsed.rateLimited) {
        rateLimitUntilRef.current = Date.now() + RATE_LIMIT_WAIT_MS;
        return;
      }
      if (!parsed.ok || !parsed.data) return;
      if (parsed.data?.gameType === 'tictactoe' && parsed.data?.state) {
        applyAuthoritativeState.current(parsed.data.state);
      }
    } catch {
      // Transient network error — keep current visible board intact
    }
  });

  // Apply initial state when switching into a room
  useEffect(() => {
    if (!isOnline || !onlineRoomId) return;
    if (initialOnlineState && Array.isArray(initialOnlineState.board) && initialOnlineState.board.length === 9) {
      applyAuthoritativeState.current(initialOnlineState);
    }
  }, [isOnline, onlineRoomId, initialOnlineState]);

  // Socket listeners + safety HTTP sync for Online multiplayer (keyed ONLY on room ID)
  useEffect(() => {
    if (!isOnline || !onlineRoomId) return;
    lastScoredRoundRef.current = null;
    lastBoardSignatureRef.current = '';
    lastVersionRef.current =
      typeof initialOnlineState?.version === 'number' ? initialOnlineState.version : 0;

    // Immediately pull current room state from both socket and HTTP
    socket.send('request_room_state', { roomId: onlineRoomId });
    fetchLatestRoomState.current(onlineRoomId);

    const handlePossibleState = (payload: any) => {
      if (payload?.state) {
        applyAuthoritativeState.current(payload.state);
      }
    };

    const unbindState = socket.on('ttt_state_updated', handlePossibleState);
    const unbindJoined = socket.on('player_joined', handlePossibleState);
    const unbindRoomJoined = socket.on('room_joined', handlePossibleState);
    const unbindMatchFound = socket.on('match_found', handlePossibleState);

    const unbindChat = socket.on('chat_message', (msg: ChatMessage) => {
      setOnlineMessages(prev => [...prev.slice(-20), msg]);
    });

    // Periodic safety sync keeps both players' boards identical even if a WS event drops
    const syncTimer = window.setInterval(() => {
      fetchLatestRoomState.current(onlineRoomId);
    }, 3000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        fetchLatestRoomState.current(onlineRoomId);
        socket.send('request_room_state', { roomId: onlineRoomId });
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      unbindState();
      unbindJoined();
      unbindRoomJoined();
      unbindMatchFound();
      unbindChat();
      window.clearInterval(syncTimer);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [isOnline, onlineRoomId]);

  // AI Turn Trigger
  useEffect(() => {
    if (isOnline || mode !== 'ai' || winner !== null) return;

    const aiSymbol = playerSymbol === 'X' ? 'O' : 'X';
    if (turn === aiSymbol) {
      const timer = setTimeout(() => {
        makeAIMove(aiSymbol);
      }, 450);
      return () => clearTimeout(timer);
    }
  }, [board, turn, winner, mode, isOnline, playerSymbol, aiDifficulty]);

  // Check board state helper
  const checkWinner = (currentBoard: BoardCell[]) => {
    for (const combo of WINNING_COMBOS) {
      const [a, b, c] = combo;
      if (currentBoard[a] && currentBoard[a] === currentBoard[b] && currentBoard[a] === currentBoard[c]) {
        return { winner: currentBoard[a], line: combo };
      }
    }
    if (currentBoard.every(cell => cell !== null)) {
      return { winner: 'tie', line: null };
    }
    return null;
  };

  // AI Logic (Easy, Medium, Minimax Hard)
  const makeAIMove = (aiSymbol: 'X' | 'O') => {
    const humanSymbol = aiSymbol === 'X' ? 'O' : 'X';
    const emptyIndices = board
      .map((val, idx) => (val === null ? idx : null))
      .filter((v): v is number => v !== null);

    if (emptyIndices.length === 0) return;

    let targetIndex = emptyIndices[0];

    if (aiDifficulty === 'easy') {
      // Random move
      targetIndex = emptyIndices[Math.floor(Math.random() * emptyIndices.length)];
    } else if (aiDifficulty === 'medium') {
      // 1. Can AI win?
      let found = false;
      for (const idx of emptyIndices) {
        const temp = [...board];
        temp[idx] = aiSymbol;
        if (checkWinner(temp)?.winner === aiSymbol) {
          targetIndex = idx;
          found = true;
          break;
        }
      }
      // 2. Can human win? Block them
      if (!found) {
        for (const idx of emptyIndices) {
          const temp = [...board];
          temp[idx] = humanSymbol;
          if (checkWinner(temp)?.winner === humanSymbol) {
            targetIndex = idx;
            found = true;
            break;
          }
        }
      }
      // 3. Otherwise pick center or random
      if (!found) {
        if (board[4] === null && Math.random() > 0.3) {
          targetIndex = 4;
        } else {
          targetIndex = emptyIndices[Math.floor(Math.random() * emptyIndices.length)];
        }
      }
    } else {
      // Hard: Minimax (Unbeatable)
      targetIndex = getBestMinimaxMove([...board], aiSymbol, humanSymbol);
    }

    applyLocalMove(targetIndex, aiSymbol);
  };

  // Minimax Algorithm
  const getBestMinimaxMove = (currentBoard: BoardCell[], ai: 'X' | 'O', human: 'X' | 'O'): number => {
    let bestScore = -Infinity;
    let bestMove = 0;

    for (let i = 0; i < 9; i++) {
      if (currentBoard[i] === null) {
        currentBoard[i] = ai;
        const score = minimax(currentBoard, 0, false, ai, human);
        currentBoard[i] = null;
        if (score > bestScore) {
          bestScore = score;
          bestMove = i;
        }
      }
    }
    return bestMove;
  };

  const minimax = (currentBoard: BoardCell[], depth: number, isMaximizing: boolean, ai: 'X' | 'O', human: 'X' | 'O'): number => {
    const res = checkWinner(currentBoard);
    if (res) {
      if (res.winner === ai) return 10 - depth;
      if (res.winner === human) return depth - 10;
      if (res.winner === 'tie') return 0;
    }

    if (depth >= 6) return 0; // limit depth for fast response

    if (isMaximizing) {
      let maxEval = -Infinity;
      for (let i = 0; i < 9; i++) {
        if (currentBoard[i] === null) {
          currentBoard[i] = ai;
          const evaluation = minimax(currentBoard, depth + 1, false, ai, human);
          currentBoard[i] = null;
          maxEval = Math.max(maxEval, evaluation);
        }
      }
      return maxEval;
    } else {
      let minEval = Infinity;
      for (let i = 0; i < 9; i++) {
        if (currentBoard[i] === null) {
          currentBoard[i] = human;
          const evaluation = minimax(currentBoard, depth + 1, true, ai, human);
          currentBoard[i] = null;
          minEval = Math.min(minEval, evaluation);
        }
      }
      return minEval;
    }
  };

  // Handle cell click
  const handleCellClick = (index: number) => {
    if (board[index] !== null || winner !== null) return;

    if (isOnline) {
      const isSolo = onlinePlayers.length <= 1;
      const mySymbol = onlinePlayerIndex === 0 ? 'X' : 'O';

      // When 2 connected players are in room, enforce strict turn order
      if (!isSolo && turn !== mySymbol) {
        return; // Not your turn!
      }

      const symbolToPlace = isSolo ? turn : mySymbol;

      socket.send('game_action', {
        roomId: onlineRoomId,
        action: 'make_move',
        data: { index, symbol: symbolToPlace, allowSoloOrBot: true }
      });
      return;
    }

    // Local / AI mode
    if (mode === 'ai' && turn !== playerSymbol) {
      return; // Wait for AI
    }

    applyLocalMove(index, turn);
  };

  const applyLocalMove = (index: number, symbol: 'X' | 'O') => {
    const nextBoard = [...board];
    nextBoard[index] = symbol;
    setBoard(nextBoard);
    setLastMoveIndex(index);
    sound.playMove();

    const result = checkWinner(nextBoard);
    if (result) {
      setWinner(result.winner as any);
      setWinningLine(result.line);

      if (result.winner !== 'tie') {
        sound.playWin();
        confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
        setScores(prev => ({ ...prev, [result.winner]: prev[result.winner as 'X' | 'O'] + 1 }));
        if (mode === 'ai') {
          onUpdateStats('ttt', result.winner === playerSymbol, false);
        }
      } else {
        sound.playBlock();
        setScores(prev => ({ ...prev, ties: prev.ties + 1 }));
        if (mode === 'ai') {
          onUpdateStats('ttt', false, true);
        }
      }
    } else {
      setTurn(symbol === 'X' ? 'O' : 'X');
    }
  };

  const handleRestart = () => {
    sound.playButton();
    if (isOnline) {
      socket.send('game_action', {
        roomId: onlineRoomId,
        action: 'restart_game',
      });
    } else {
      setBoard(Array(9).fill(null));
      setWinner(null);
      setWinningLine(null);
      setLastMoveIndex(null);
      setRound(r => r + 1);
      setTurn((round + 1) % 2 === 1 ? 'X' : 'O');
    }
  };

  const handleResetScores = () => {
    sound.playButton();
    if (isOnline) {
      socket.send('game_action', {
        roomId: onlineRoomId,
        action: 'reset_scores',
      });
    } else {
      setScores({ X: 0, O: 0, ties: 0 });
      handleRestart();
    }
  };

  const handleCopyCode = () => {
    if (!onlineRoomId) return;
    navigator.clipboard.writeText(onlineRoomId);
    setCopiedCode(true);
    sound.playButton();
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const isSoloOnline = isOnline && onlinePlayers.length <= 1;
  const mySymbol = isOnline ? (onlinePlayerIndex === 0 ? 'X' : 'O') : playerSymbol;
  const isMyTurn = isOnline ? (isSoloOnline || turn === mySymbol) : (mode === 'ai' ? turn === playerSymbol : true);

  const opponentPlayer = onlinePlayers.find(p => p.playerIndex !== onlinePlayerIndex);
  const mePlayer = onlinePlayers.find(p => p.playerIndex === onlinePlayerIndex);

  return (
    <div className="w-full max-w-4xl mx-auto flex flex-col items-center">
      {/* Top Status & Mode Banner */}
      <div className="w-full flex flex-wrap items-center justify-between gap-3 bg-slate-900/90 border border-cyan-500/30 p-3 sm:p-4 rounded-2xl shadow-xl backdrop-blur-md mb-6">
        
        {/* Left: Mode / Room Info */}
        <div className="flex items-center gap-3">
          {isOnline ? (
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <div className="flex flex-col">
                <span className="text-xs font-mono uppercase text-cyan-400">Online Match</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-arcade text-xs text-white">ROOM: {onlineRoomId}</span>
                  <button 
                    onClick={handleCopyCode} 
                    className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white transition"
                    title="Copy Room ID"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
              <button
                onClick={() => { sound.playButton(); setMode('ai'); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                  mode === 'ai' ? 'bg-cyan-500 text-slate-950 shadow-md' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Bot className="w-3.5 h-3.5" />
                VS AI
              </button>
              <button
                onClick={() => { sound.playButton(); setMode('local'); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                  mode === 'local' ? 'bg-cyan-500 text-slate-950 shadow-md' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Pass & Play
              </button>
            </div>
          )}
        </div>

        {/* Right: Controls & AI Difficulty */}
        <div className="flex items-center gap-2">
          {!isOnline && mode === 'ai' && (
            <div className="flex items-center gap-1 bg-slate-950 px-2 py-1 rounded-xl border border-slate-800 text-xs">
              <span className="text-slate-400 mr-1 hidden sm:inline">Bot:</span>
              {(['easy', 'medium', 'hard'] as AIDifficulty[]).map((diff) => (
                <button
                  key={diff}
                  onClick={() => { sound.playButton(); setAiDifficulty(diff); }}
                  className={`px-2 py-1 rounded capitalize font-medium transition ${
                    aiDifficulty === diff
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {diff}
                </button>
              ))}
            </div>
          )}

          {isOnline && (
            <button
              onClick={async () => {
                if (!onlineRoomId) return;
                sound.playButton();
                setIsSyncing(true);
                socket.send('request_room_state', { roomId: onlineRoomId });
                await fetchLatestRoomState.current(onlineRoomId);
                setTimeout(() => setIsSyncing(false), 300);
              }}
              title="Sync Board Now"
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-xs font-mono flex items-center gap-1.5 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sync</span>
            </button>
          )}

          {isOnline && onExitOnline && (
            <button
              onClick={() => { sound.playButton(); onExitOnline(); }}
              className="px-3 py-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 border border-rose-500/40 text-rose-300 text-xs font-semibold transition"
            >
              Leave Room
            </button>
          )}

          <button
            onClick={handleResetScores}
            title="Reset All Scores"
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Players Card Bar */}
      <div className="w-full grid grid-cols-2 gap-3 sm:gap-6 mb-6">
        {/* Player X Card */}
        <div className={`p-4 rounded-2xl border transition-all flex items-center justify-between ${
          turn === 'X' && !winner
            ? 'bg-gradient-to-r from-cyan-950/60 to-slate-900 border-cyan-400 shadow-lg shadow-cyan-500/20 ring-1 ring-cyan-400'
            : 'bg-slate-900/60 border-slate-800 opacity-80'
        }`}>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-cyan-950 border border-cyan-500/40 flex items-center justify-center text-2xl font-arcade text-cyan-400 glow-cyan">
              X
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold text-white">
                  {isOnline ? (mePlayer?.playerIndex === 0 ? mePlayer.name : opponentPlayer?.name || 'Player 1') : (mode === 'ai' ? userProfile.name : 'Player 1')}
                </span>
                {isOnline && mePlayer?.playerIndex === 0 && (
                  <span className="text-[10px] px-1 bg-cyan-950 text-cyan-300 rounded border border-cyan-700/50">YOU</span>
                )}
              </div>
              <span className="text-xs font-mono text-cyan-400/80">
                Score: <span className="font-bold text-white text-sm">{scores.X}</span>
              </span>
            </div>
          </div>
          {turn === 'X' && !winner && (
            <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 animate-pulse">
              TURN
            </span>
          )}
        </div>

        {/* Player O Card */}
        <div className={`p-4 rounded-2xl border transition-all flex items-center justify-between ${
          turn === 'O' && !winner
            ? 'bg-gradient-to-r from-pink-950/60 to-slate-900 border-pink-400 shadow-lg shadow-pink-500/20 ring-1 ring-pink-400'
            : 'bg-slate-900/60 border-slate-800 opacity-80'
        }`}>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-pink-950 border border-pink-500/40 flex items-center justify-center text-2xl font-arcade text-pink-400 glow-magenta">
              O
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold text-white">
                  {isOnline ? (mePlayer?.playerIndex === 1 ? mePlayer.name : opponentPlayer?.name || 'Waiting...') : (mode === 'ai' ? `Bot (${aiDifficulty})` : 'Player 2')}
                </span>
                {isOnline && mePlayer?.playerIndex === 1 && (
                  <span className="text-[10px] px-1 bg-pink-950 text-pink-300 rounded border border-pink-700/50">YOU</span>
                )}
              </div>
              <span className="text-xs font-mono text-pink-400/80">
                Score: <span className="font-bold text-white text-sm">{scores.O}</span>
              </span>
            </div>
          </div>
          {turn === 'O' && !winner && (
            <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-300 border border-pink-500/40 animate-pulse">
              TURN
            </span>
          )}
        </div>
      </div>

      {/* Online Waiting Notice if 2nd player hasn't joined */}
      {isOnline && onlinePlayers.length < 2 && (
        <div className="w-full mb-6 p-4 rounded-xl bg-amber-950/30 border border-amber-500/40 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <div className="flex items-center gap-3">
            <div className="w-3 h-3 rounded-full bg-amber-400 animate-ping" />
            <div>
              <h4 className="text-sm font-bold text-amber-300">Room Ready • Waiting for Player 2</h4>
              <p className="text-xs text-slate-300">Share room code to invite a friend, make your move on the board now, or add a bot!</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                sound.playButton();
                socket.send('add_bot', { roomId: onlineRoomId });
              }}
              className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition active:scale-95 shadow-md shadow-cyan-500/20"
            >
              <Bot className="w-4 h-4" />
              Add AI Bot 🤖
            </button>
            <button
              onClick={handleCopyCode}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition active:scale-95"
            >
              {copiedCode ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
              {copiedCode ? 'Copied Code!' : `Copy Code (${onlineRoomId})`}
            </button>
          </div>
        </div>
      )}

      {/* Main Board Arena */}
      <div className="relative p-5 sm:p-7 bg-slate-900/95 border-2 border-cyan-500/40 rounded-3xl shadow-2xl shadow-cyan-950/50 backdrop-blur-md mb-6">
        {/* Clear Identity & Turn Banner */}
        <div className="mb-4 flex items-center justify-between gap-2 text-xs font-mono">
          <span
            className={`px-2.5 py-1 rounded-lg border font-bold ${
              mySymbol === 'X'
                ? 'bg-cyan-950 border-cyan-400/70 text-cyan-300'
                : 'bg-pink-950 border-pink-400/70 text-pink-300'
            }`}
          >
            {isOnline ? (isSoloOnline ? 'SOLO / HOST' : `YOU ARE ${mySymbol}`) : `PLAYING ${turn}`}
          </span>

          <span
            className={`px-2.5 py-1 rounded-lg font-bold border ${
              winner
                ? 'bg-emerald-950 border-emerald-400/70 text-emerald-300'
                : isMyTurn
                ? 'bg-amber-950/80 border-amber-400/70 text-amber-300'
                : 'bg-slate-800 border-slate-600 text-slate-300'
            }`}
          >
            {winner
              ? winner === 'tie'
                ? 'DRAW!'
                : `${winner} WINS!`
              : isMyTurn
              ? `YOUR TURN (${isOnline ? (isSoloOnline ? turn : mySymbol) : turn})`
              : `WAITING FOR ${turn}`}
          </span>
        </div>

        {/* High-contrast 3x3 grid — claimed tiles stay 100% solid and clearly visible */}
        <div className="grid grid-cols-3 gap-3 sm:gap-4 w-72 h-72 sm:w-96 sm:h-96 bg-slate-950/90 p-3 rounded-2xl border border-slate-700/80">
          {board.map((cell, idx) => {
            const isWinningCell = winningLine?.includes(idx);
            const isLastMove = lastMoveIndex === idx && cell !== null && !isWinningCell;
            const canClick = cell === null && !winner && isMyTurn;

            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleCellClick(idx)}
                aria-label={cell ? `Cell ${idx + 1}: ${cell}` : `Cell ${idx + 1}: empty`}
                aria-disabled={!canClick}
                className={`relative rounded-2xl flex items-center justify-center transition-all duration-150 select-none ${
                  canClick
                    ? 'bg-slate-900 border-2 border-slate-600 hover:bg-slate-800 hover:border-cyan-400 hover:scale-[1.02] cursor-pointer'
                    : 'cursor-default'
                } ${
                  isWinningCell
                    ? cell === 'X'
                      ? 'bg-cyan-500/35 border-2 border-cyan-300 shadow-lg shadow-cyan-500/40 scale-[1.04]'
                      : 'bg-pink-500/35 border-2 border-pink-300 shadow-lg shadow-pink-500/40 scale-[1.04]'
                    : cell === 'X'
                    ? isLastMove
                      ? 'bg-cyan-950/90 border-2 border-amber-400 shadow-lg shadow-amber-500/25'
                      : 'bg-cyan-950/80 border-2 border-cyan-400/75 shadow-inner'
                    : cell === 'O'
                    ? isLastMove
                      ? 'bg-pink-950/90 border-2 border-amber-400 shadow-lg shadow-amber-500/25'
                      : 'bg-pink-950/80 border-2 border-pink-400/75 shadow-inner'
                    : !canClick
                    ? 'bg-slate-900/90 border-2 border-slate-700/70'
                    : ''
                }`}
              >
                {isLastMove && (
                  <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-amber-400 shadow shadow-amber-400/80" title="Last move" />
                )}

                {cell === 'X' && (
                  <svg
                    viewBox="0 0 100 100"
                    className="w-14 h-14 sm:w-20 sm:h-20 text-cyan-300 drop-shadow-[0_0_10px_rgba(34,211,238,0.85)] opacity-100"
                    aria-hidden="true"
                  >
                    <line x1="22" y1="22" x2="78" y2="78" stroke="currentColor" strokeWidth="14" strokeLinecap="round" />
                    <line x1="78" y1="22" x2="22" y2="78" stroke="currentColor" strokeWidth="14" strokeLinecap="round" />
                  </svg>
                )}

                {cell === 'O' && (
                  <svg
                    viewBox="0 0 100 100"
                    className="w-14 h-14 sm:w-20 sm:h-20 text-pink-300 drop-shadow-[0_0_10px_rgba(244,114,182,0.85)] opacity-100"
                    aria-hidden="true"
                  >
                    <circle cx="50" cy="50" r="30" fill="none" stroke="currentColor" strokeWidth="14" />
                  </svg>
                )}

                {cell === null && !winner && isMyTurn && (
                  <span className="opacity-0 hover:opacity-30 text-slate-300 text-3xl sm:text-4xl font-arcade transition-opacity">
                    {isOnline ? (isSoloOnline ? turn : mySymbol) : turn}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Turn prompt footer below grid */}
        <div className="mt-4 flex items-center justify-between text-xs text-slate-300 font-mono">
          <span>Ties: <strong className="text-white">{scores.ties}</strong></span>
          <span className="flex items-center gap-1.5">
            {isOnline && (
              <span className="w-2 h-2 rounded-full bg-emerald-400" title="Live board sync active" />
            )}
            {winner ? (
              <span className="font-bold text-emerald-400">
                {winner === 'tie' ? "IT'S A DRAW!" : `${winner} WINS THE ROUND!`}
              </span>
            ) : isMyTurn ? (
              <span className="text-cyan-300 font-bold">Tap any open tile</span>
            ) : (
              <span className="text-slate-300">Opponent is moving ({turn})...</span>
            )}
          </span>
          <span>Round {round}</span>
        </div>
      </div>

      {/* Victory / Rematch Banner */}
      {winner && (
        <div className="w-full max-w-md p-4 mb-6 rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-cyan-500/50 shadow-2xl text-center animate-in zoom-in-95 duration-200">
          <div className="flex items-center justify-center gap-2 mb-2">
            <Sparkles className="w-5 h-5 text-amber-400 animate-spin" />
            <h3 className="font-arcade text-lg text-white">
              {winner === 'tie' ? 'STALEMATE!' : `${winner} CLAIMS VICTORY!`}
            </h3>
            <Sparkles className="w-5 h-5 text-amber-400 animate-spin" />
          </div>
          <p className="text-xs text-slate-300 mb-4">
            {winner === 'tie' ? 'Both players played with tactical precision.' : 'Phenomenal game! Ready for the next round?'}
          </p>
          <button
            onClick={handleRestart}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/30 transition active:scale-95"
          >
            <RefreshCw className="w-4 h-4" />
            Next Round (Play Again)
          </button>
        </div>
      )}

      {/* Online Chat and Taunt bar */}
      {isOnline && (
        <div className="w-full max-w-lg">
          <ChatAndTaunts
            messages={onlineMessages}
            onSendMessage={(text, type) => {
              socket.send('game_action', {
                roomId: onlineRoomId,
                action: 'chat',
                data: { text, type }
              });
            }}
          />
        </div>
      )}
    </div>
  );
};
