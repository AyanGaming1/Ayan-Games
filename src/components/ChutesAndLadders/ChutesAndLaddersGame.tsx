import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  ArrowLeft, RotateCcw, Volume2, VolumeX, Users, Trophy, 
  Sparkles, Bot, User, Share2, Play, ChevronRight, HelpCircle, Copy, Check
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { ChutesPlayer, ChutesTransition, UserProfile, RoomPlayer } from '../../types';
import { sound } from '../../services/audio';
import { socket } from '../../services/socket';

const PLAYER_COLORS = ['#f59e0b', '#10b981', '#ec4899', '#3b82f6'];

interface ChutesAndLaddersGameProps {
  userProfile: UserProfile;
  onExit: () => void;
  onlineRoomId?: string | null;
  onlinePlayerIndex?: number;
  onlinePlayers?: RoomPlayer[];
}

// Authentic Chutes and Ladders Pairs
const TRANSITIONS: ChutesTransition[] = [
  // Ladders (Good deeds climb up!)
  { from: 4, to: 14, type: 'ladder', title: '🧹 Cleaning Toys', desc: 'Good helper! Climbed up to 14!' },
  { from: 9, to: 31, type: 'ladder', title: '🍎 Eating Fruit', desc: 'Healthy energy! Climbed up to 31!' },
  { from: 21, to: 42, type: 'ladder', title: '🍪 Sharing Cookies', desc: 'Kind friend! Climbed up to 42!' },
  { from: 28, to: 84, type: 'ladder', title: '🐶 Rescuing Puppy', desc: 'Super hero deed! Climbed all the way to 84!' },
  { from: 51, to: 67, type: 'ladder', title: '📚 Reading Books', desc: 'Smart learner! Climbed up to 67!' },
  { from: 71, to: 91, type: 'ladder', title: '🌻 Planting Flowers', desc: 'Green thumb! Climbed up to 91!' },
  { from: 80, to: 100, type: 'ladder', title: '🏆 Finishing Chores', desc: 'Golden effort! Reached 100 for the win!' },

  // Chutes (Slides)
  { from: 16, to: 6, type: 'chute', title: '🐱 Pulling Cat Tail', desc: 'Oops! Slid down to 6!' },
  { from: 47, to: 26, type: 'chute', title: '🍬 Too Much Candy', desc: 'Tummy ache! Slid down to 26!' },
  { from: 49, to: 11, type: 'chute', title: '⚠️ Running in Hall', desc: 'Slipped on floor! Slid down to 11!' },
  { from: 56, to: 53, type: 'chute', title: '⚽ Kicking Indoors', desc: 'Watch out! Slid down to 53!' },
  { from: 62, to: 19, type: 'chute', title: '🌧️ Mud Puddle Splash', desc: 'Muddy shoes! Slid down to 19!' },
  { from: 64, to: 60, type: 'chute', title: '⏰ Late for School', desc: 'Missed the bus! Slid down to 60!' },
  { from: 87, to: 24, type: 'chute', title: '🚲 Bike Without Helmet', desc: 'Safety first! Slid down to 24!' },
  { from: 93, to: 73, type: 'chute', title: '🌙 Staying Up Late', desc: 'Sleepy yawns! Slid down to 73!' },
  { from: 95, to: 75, type: 'chute', title: '🧸 Breaking Toys', desc: 'Be gentle! Slid down to 75!' },
  { from: 98, to: 78, type: 'chute', title: '🙅 Not Sharing', desc: 'Play together! Slid down to 78!' },
];

// Wheel Colors for the 6 Slices
const WHEEL_SECTORS = [
  { num: 1, color: '#ef4444', label: '1' }, // Red
  { num: 2, color: '#f97316', label: '2' }, // Orange
  { num: 3, color: '#eab308', label: '3' }, // Yellow
  { num: 4, color: '#10b981', label: '4' }, // Green
  { num: 5, color: '#3b82f6', label: '5' }, // Blue
  { num: 6, color: '#a855f7', label: '6' }, // Purple
];

export const ChutesAndLaddersGame: React.FC<ChutesAndLaddersGameProps> = ({
  userProfile,
  onExit,
  onlineRoomId,
  onlinePlayerIndex = 0,
  onlinePlayers = [],
}) => {
  // Game Setup
  const [playersCount, setPlayersCount] = useState<number>(2);
  const [gameMode, setGameMode] = useState<'vs_bot' | 'pass_and_play' | 'online'>(
    onlineRoomId ? 'online' : 'vs_bot'
  );

  // Players state
  const [players, setPlayers] = useState<ChutesPlayer[]>(() => {
    return [
      { id: 'p1', name: userProfile.name || 'Player 1', avatar: userProfile.avatar || '🦁', color: '#f59e0b', position: 1 },
      { id: 'p2', name: 'Panda Bot', avatar: '🐼', color: '#10b981', position: 1, isBot: true },
      { id: 'p3', name: 'Bunny Bot', avatar: '🐰', color: '#ec4899', position: 1, isBot: true },
      { id: 'p4', name: 'Fox Bot', avatar: '🦊', color: '#3b82f6', position: 1, isBot: true },
    ].slice(0, 2);
  });

  const [currentTurn, setCurrentTurn] = useState<number>(0);
  const [isSpinning, setIsSpinning] = useState<boolean>(false);
  const [spinnerAngle, setSpinnerAngle] = useState<number>(0);
  const [lastSpinResult, setLastSpinResult] = useState<number | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>('Spin the wheel to begin!');
  const [winner, setWinner] = useState<ChutesPlayer | null>(null);
  const [isMoving, setIsMoving] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const isOnline = !!onlineRoomId;

  const playersRef = useRef(players);
  const spinnerAngleRef = useRef(spinnerAngle);
  const spinTickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isMountedRef = useRef(true);
  playersRef.current = players;
  spinnerAngleRef.current = spinnerAngle;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (spinTickRef.current) clearInterval(spinTickRef.current);
    };
  }, []);

  const mapRoomPlayers = useCallback((roomPlayers: RoomPlayer[], positionsMap?: Record<string, number>): ChutesPlayer[] => {
    return roomPlayers.map((rp, idx) => ({
      id: rp.id,
      name: rp.name || `Player ${idx + 1}`,
      avatar: rp.avatar || (rp.isBot ? '🤖' : '🦁'),
      color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
      position: positionsMap?.[rp.id] ?? 1,
      isBot: !!rp.isBot,
    }));
  }, []);

  // Synchronize players with playersCount (local modes only)
  useEffect(() => {
    if (onlineRoomId) return;

    setPlayers(() => {
      const template = [
        { id: 'p1', name: userProfile.name || 'You', avatar: userProfile.avatar || '🦁', color: '#f59e0b', position: 1 },
        { id: 'p2', name: gameMode === 'pass_and_play' ? 'Player 2' : 'Panda Bot', avatar: '🐼', color: '#10b981', position: 1, isBot: gameMode === 'vs_bot' },
        { id: 'p3', name: gameMode === 'pass_and_play' ? 'Player 3' : 'Bunny Bot', avatar: '🐰', color: '#ec4899', position: 1, isBot: gameMode === 'vs_bot' },
        { id: 'p4', name: gameMode === 'pass_and_play' ? 'Player 4' : 'Fox Bot', avatar: '🦊', color: '#3b82f6', position: 1, isBot: gameMode === 'vs_bot' },
      ];
      return template.slice(0, playersCount);
    });
  }, [playersCount, gameMode, userProfile, onlineRoomId]);

  // Synchronize onlinePlayers prop into board tokens (preserving current positions)
  useEffect(() => {
    if (!onlineRoomId || !onlinePlayers.length) return;
    setPlayers(prev => {
      const posMap: Record<string, number> = {};
      prev.forEach(p => { posMap[p.id] = p.position; });
      return mapRoomPlayers(onlinePlayers, posMap);
    });
  }, [onlineRoomId, onlinePlayers, mapRoomPlayers]);

  // Animate a single move step-by-step (shared between local & server-authoritative online spins)
  const animateMove = useCallback(async (
    playerIdx: number,
    playerId: string | null,
    playerName: string,
    startPos: number,
    landingPos: number,
    finalPos: number,
    bounced: boolean,
    transition: ChutesTransition | null,
    didWin: boolean,
    nextTurn: number,
    authoritativePositions?: Record<string, number>
  ) => {
    if (!isMountedRef.current) return;
    setIsMoving(true);

    if (bounced) {
      sound.speakKidVoice(`Bounced off 100 back to ${landingPos}!`);
    }

    // Step-by-step hopping animation from startPos to landingPos
    let currentStep = startPos;
    const maxSteps = 20;
    let steps = 0;
    while (currentStep !== landingPos && steps < maxSteps) {
      if (!isMountedRef.current) return;
      steps++;
      if (currentStep < landingPos) currentStep++;
      else currentStep--;

      sound.playBoing();
      const stepVal = currentStep;
      setPlayers(prev => {
        const copy = [...prev];
        const idx = playerId ? copy.findIndex(p => p.id === playerId) : playerIdx;
        if (idx >= 0 && copy[idx]) {
          copy[idx] = { ...copy[idx], position: stepVal };
        }
        return copy;
      });
      await new Promise(r => setTimeout(r, 170));
    }

    if (transition) {
      await new Promise(r => setTimeout(r, 320));
      if (!isMountedRef.current) return;
      if (transition.type === 'ladder') {
        sound.playLadderUp();
        sound.speakKidVoice(`Ladder! ${transition.title}! Climbing up to ${transition.to}!`);
        setBannerNotice(`🪜 LADDER! ${playerName} climbed to ${transition.to}! (${transition.title})`);
      } else {
        sound.playSlideDown();
        sound.speakKidVoice(`Chute! ${transition.title}! Sliding down to ${transition.to}!`);
        setBannerNotice(`🛝 CHUTE! ${playerName} slid to ${transition.to}! (${transition.title})`);
      }

      setPlayers(prev => {
        const copy = [...prev];
        const idx = playerId ? copy.findIndex(p => p.id === playerId) : playerIdx;
        if (idx >= 0 && copy[idx]) {
          copy[idx] = { ...copy[idx], position: finalPos };
        }
        return copy;
      });
      await new Promise(r => setTimeout(r, 380));
    } else {
      setBannerNotice(`${playerName} moved to square ${finalPos}!`);
    }

    if (!isMountedRef.current) return;

    // Reconcile final authoritative positions if provided by server
    if (authoritativePositions) {
      setPlayers(prev => prev.map(p => ({
        ...p,
        position: authoritativePositions[p.id] ?? p.position,
      })));
    }

    if (didWin) {
      const winPlayer = playersRef.current.find(p => (playerId ? p.id === playerId : false)) || playersRef.current[playerIdx];
      if (winPlayer) setWinner({ ...winPlayer, position: 100 });
      sound.playWin();
      sound.speakKidVoice(`Congratulations! ${playerName} reached square 100 and won Chutes and Ladders!`);
      confetti({
        particleCount: 200,
        spread: 100,
        origin: { y: 0.6 },
        colors: ['#f59e0b', '#10b981', '#3b82f6', '#ec4899', '#a855f7'],
      });
    } else {
      setCurrentTurn(nextTurn);
    }

    setIsMoving(false);
  }, []);

  // Animate spinner wheel to a chosen number (1-6), then invoke callback
  const playWheelSpin = useCallback((spinNumber: number, actorName: string, onDone: () => void) => {
    setIsSpinning(true);
    setLastSpinResult(null);
    sound.playMove();

    const sliceIndex = spinNumber - 1;
    const targetWedgeAngle = (360 - sliceIndex * 60) % 360;
    const currentAngle = spinnerAngleRef.current;
    const currentBaseAngle = currentAngle % 360;
    const diff = (targetWedgeAngle - currentBaseAngle + 360) % 360;
    const fullSpins = (4 + Math.floor(Math.random() * 2)) * 360;
    const finalAngle = currentAngle + fullSpins + diff;
    setSpinnerAngle(finalAngle);

    if (spinTickRef.current) clearInterval(spinTickRef.current);
    spinTickRef.current = setInterval(() => {
      sound.playSpinTick();
    }, 120);

    setTimeout(() => {
      if (spinTickRef.current) {
        clearInterval(spinTickRef.current);
        spinTickRef.current = null;
      }
      if (!isMountedRef.current) return;
      setIsSpinning(false);
      setLastSpinResult(spinNumber);
      sound.playButton();
      sound.speakKidVoice(`${actorName} spun a ${spinNumber}!`);
      setBannerNotice(`${actorName} spun a ${spinNumber}!`);
      onDone();
    }, 1600);
  }, []);

  // Reset Board / Rematch
  const handleResetBoard = useCallback((broadcast = true) => {
    sound.playButton();
    if (spinTickRef.current) {
      clearInterval(spinTickRef.current);
      spinTickRef.current = null;
    }
    setIsSpinning(false);
    setIsMoving(false);
    setPlayers(prev => prev.map(p => ({ ...p, position: 1 })));
    setCurrentTurn(0);
    setWinner(null);
    setLastSpinResult(null);
    setBannerNotice('Board reset! Spin the wheel to begin!');

    if (broadcast && onlineRoomId) {
      socket.send('game_action', {
        roomId: onlineRoomId,
        action: 'restart_game',
        data: {},
      });
    }
  }, [onlineRoomId]);

  // Online Room Sync
  useEffect(() => {
    if (!onlineRoomId) return;

    socket.send('request_room_state', { roomId: onlineRoomId });

    const unbindRoomState = socket.on('chutes_room_state', (payload: any) => {
      const { state, players: roomPlayers } = payload || {};
      if (Array.isArray(roomPlayers) && roomPlayers.length > 0) {
        const mapped = mapRoomPlayers(roomPlayers, state?.positions);
        setPlayers(mapped);
        if (state?.winnerId) {
          const w = mapped.find(p => p.id === state.winnerId);
          if (w) setWinner(w);
        }
      }
      if (state) {
        setCurrentTurn(state.turnIndex ?? 0);
        if (state.lastSpin) setLastSpinResult(state.lastSpin);
      }
    });

    const unbindAction = socket.on('chutes_room_action', (payload: any) => {
      const { action, data, players: roomPlayers } = payload || {};
      if (action === 'spin_result' && data) {
        if (Array.isArray(roomPlayers) && roomPlayers.length > 0) {
          setPlayers(prev => {
            const posMap: Record<string, number> = {};
            prev.forEach(p => { posMap[p.id] = p.position; });
            return mapRoomPlayers(roomPlayers, posMap);
          });
        }
        const actorName = data.playerName || 'Player';
        playWheelSpin(data.spinNumber, actorName, () => {
          animateMove(
            data.playerIndex,
            data.playerId,
            actorName,
            data.startPos,
            data.landingPos,
            data.finalPos,
            !!data.bounced,
            data.transition || null,
            !!data.didWin,
            data.nextTurn ?? 0,
            data.positions
          );
        });
      } else if (action === 'restart_game') {
        handleResetBoard(false);
        if (Array.isArray(roomPlayers) && roomPlayers.length > 0) {
          setPlayers(mapRoomPlayers(roomPlayers));
        }
      }
    });

    return () => {
      unbindRoomState();
      unbindAction();
    };
  }, [onlineRoomId, mapRoomPlayers, playWheelSpin, animateMove, handleResetBoard]);

  // Spin the Wheel (1 to 6)
  const handleSpinWheel = useCallback((forcedPlayerIdx?: number) => {
    if (isSpinning || isMoving || winner) return;

    const actingPlayerIdx = forcedPlayerIdx !== undefined ? forcedPlayerIdx : currentTurn;
    const actingPlayer = players[actingPlayerIdx];
    if (!actingPlayer) return;

    if (onlineRoomId) {
      const isHostForBot = onlinePlayerIndex === 0 && actingPlayer.isBot;
      const isMyTurn = actingPlayerIdx === onlinePlayerIndex;
      if (!isMyTurn && !isHostForBot && players.length > 1) {
        setBannerNotice(`Waiting for ${actingPlayer.name}'s turn!`);
        return;
      }
      setIsSpinning(true);
      setBannerNotice(`Spinning wheel for ${actingPlayer.name}...`);
      socket.send('game_action', {
        roomId: onlineRoomId,
        action: 'spin_wheel',
        data: {},
      });
      return;
    }

    // Local spin
    const spinNumber = Math.floor(Math.random() * 6) + 1;
    playWheelSpin(spinNumber, actingPlayer.name, () => {
      const startPos = actingPlayer.position;
      let landingPos = startPos + spinNumber;
      let bounced = false;
      if (landingPos > 100) {
        landingPos = 100 - (landingPos - 100);
        bounced = true;
      }
      const transition = TRANSITIONS.find(t => t.from === landingPos) || null;
      const finalPos = transition ? transition.to : landingPos;
      const didWin = finalPos === 100;
      const nextTurn = (actingPlayerIdx + 1) % players.length;
      animateMove(
        actingPlayerIdx,
        actingPlayer.id,
        actingPlayer.name,
        startPos,
        landingPos,
        finalPos,
        bounced,
        transition,
        didWin,
        nextTurn
      );
    });
  }, [isSpinning, isMoving, winner, currentTurn, players, onlineRoomId, onlinePlayerIndex, playWheelSpin, animateMove]);

  // AUTOMATIC BOT SPIN: Local vs_bot OR Host in Online room when bot's turn arrives
  useEffect(() => {
    const activePlayer = players[currentTurn];
    const shouldAutoSpinLocal = !onlineRoomId && gameMode === 'vs_bot' && activePlayer?.isBot;
    const shouldAutoSpinOnline = !!onlineRoomId && onlinePlayerIndex === 0 && activePlayer?.isBot;
    if ((shouldAutoSpinLocal || shouldAutoSpinOnline) && !isSpinning && !isMoving && !winner) {
      setBannerNotice(`🤖 ${activePlayer.name} is spinning automatically...`);
      const timer = setTimeout(() => {
        handleSpinWheel(currentTurn);
      }, 950);
      return () => clearTimeout(timer);
    }
  }, [currentTurn, gameMode, onlineRoomId, onlinePlayerIndex, players, isSpinning, isMoving, winner, handleSpinWheel]);

  const handleCopyCode = () => {
    if (!onlineRoomId) return;
    navigator.clipboard?.writeText(onlineRoomId);
    setCopiedCode(true);
    sound.playButton();
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // Render 10x10 Board Grid (1 to 100)
  const boardRows = [];
  for (let r = 9; r >= 0; r--) {
    const rowSquares = [];
    const isEvenRowFromBottom = r % 2 === 1; // 1, 3, 5, 7, 9 are reversed
    for (let c = 0; c < 10; c++) {
      let num = r * 10;
      if (isEvenRowFromBottom) {
        num += (10 - c);
      } else {
        num += (c + 1);
      }
      rowSquares.push(num);
    }
    boardRows.push(rowSquares);
  }

  const activePlayer = players[currentTurn];

  return (
    <div className="w-full max-w-5xl mx-auto space-y-4 animate-in fade-in pb-12 select-none font-sans">
      
      {/* Header Bar */}
      <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-indigo-950 via-slate-900 to-purple-950 border-2 border-indigo-500/40 shadow-2xl flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => { sound.playButton(); onExit(); }}
            className="w-11 h-11 rounded-2xl bg-slate-900/90 border border-indigo-400/50 flex items-center justify-center text-indigo-300 hover:text-white hover:bg-slate-800 transition active:scale-95"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-2xl animate-bounce">🪜</span>
              <h1 className="font-arcade text-base sm:text-xl text-indigo-300 drop-shadow-[0_2px_10px_rgba(99,102,241,0.5)]">
                CHUTES AND LADDERS
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200 text-[11px] font-bold border border-indigo-500/40">
                Auto-Spinning Bots • Numbers Inside Wheel
              </span>
            </div>
            <p className="text-xs text-indigo-100/80 font-medium">
              Climb ladders with good deeds & beware of slippery chutes to reach 100!
            </p>
          </div>
        </div>

        {/* Mode Selector & Reset */}
        <div className="flex items-center gap-2 flex-wrap">
          {isOnline ? (
            <>
              <button
                onClick={handleCopyCode}
                className="px-3 py-2 rounded-xl bg-emerald-950/80 hover:bg-emerald-900/80 border border-emerald-400/50 text-emerald-200 text-xs font-mono font-bold flex items-center gap-1.5 transition"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCode ? 'Copied!' : `ROOM: ${onlineRoomId}`}
              </button>
              {players.length < 4 && (
                <button
                  onClick={() => {
                    sound.playButton();
                    socket.send('add_bot', { roomId: onlineRoomId });
                  }}
                  className="px-3 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition active:scale-95"
                >
                  <Bot className="w-3.5 h-3.5" />
                  Add Bot
                </button>
              )}
            </>
          ) : (
            <div className="flex items-center bg-slate-900 rounded-xl p-1 border border-slate-700 text-xs">
              <button
                onClick={() => { setGameMode('vs_bot'); setPlayersCount(2); }}
                className={`px-3 py-1 rounded-lg font-bold transition ${
                  gameMode === 'vs_bot' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                vs Bot (Auto-Spins)
              </button>
              <button
                onClick={() => { setGameMode('pass_and_play'); }}
                className={`px-3 py-1 rounded-lg font-bold transition ${
                  gameMode === 'pass_and_play' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Pass & Play
              </button>
            </div>
          )}

          <button
            onClick={() => handleResetBoard(true)}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1.5 transition active:scale-95"
          >
            <RotateCcw className="w-4 h-4" />
            Reset
          </button>
        </div>
      </div>

      {/* Main Game Arena: Board + Spinner Dashboard */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        
        {/* The 100-Square Board (Left 8 Cols) */}
        <div className="lg:col-span-8 bg-slate-950/90 border-2 border-indigo-500/40 rounded-3xl p-3 sm:p-5 shadow-2xl relative overflow-hidden">
          
          {/* Subtle Watermark Chute & Ladder Icons */}
          <div className="absolute top-2 right-4 text-4xl opacity-15 pointer-events-none">🪜</div>
          <div className="absolute bottom-4 left-4 text-4xl opacity-15 pointer-events-none">🛝</div>

          {/* 10x10 Board Grid */}
          <div className="grid grid-cols-10 gap-1 sm:gap-1.5 aspect-square w-full">
            {boardRows.map((row, rowIdx) => (
              <React.Fragment key={rowIdx}>
                {row.map(num => {
                  const transition = TRANSITIONS.find(t => t.from === num);
                  const isLadderBase = transition?.type === 'ladder';
                  const isChuteTop = transition?.type === 'chute';
                  const playersOnTile = players.filter(p => p.position === num);
                  const isGoal = num === 100;

                  // Tile Pastel Tint Pattern
                  const tileBg = isGoal
                    ? 'bg-gradient-to-br from-amber-400 to-yellow-500 text-slate-950 font-black ring-2 ring-white shadow-lg'
                    : isLadderBase
                    ? 'bg-emerald-950/90 border-emerald-400 text-emerald-200'
                    : isChuteTop
                    ? 'bg-rose-950/90 border-rose-400 text-rose-200'
                    : (num % 2 === 0)
                    ? 'bg-slate-900/90 text-slate-300 border-slate-800'
                    : 'bg-indigo-950/50 text-indigo-200 border-indigo-900/50';

                  return (
                    <div
                      key={num}
                      className={`relative rounded-xl border flex flex-col justify-between p-1 sm:p-1.5 transition-all text-left overflow-hidden ${tileBg} ${
                        playersOnTile.length > 0 ? 'ring-2 ring-amber-400 scale-[1.02] z-10' : ''
                      }`}
                    >
                      {/* Tile Number */}
                      <span className="text-[9px] sm:text-[11px] font-mono font-bold leading-none">
                        {num}
                      </span>

                      {/* Indicator for Ladder or Chute */}
                      {isLadderBase && (
                        <div className="absolute top-1 right-1 flex items-center text-[10px] sm:text-xs text-emerald-300 animate-bounce">
                          🪜➔{transition.to}
                        </div>
                      )}
                      {isChuteTop && (
                        <div className="absolute top-1 right-1 flex items-center text-[10px] sm:text-xs text-rose-400 animate-pulse">
                          🛝➔{transition.to}
                        </div>
                      )}
                      {isGoal && (
                        <div className="absolute top-1 right-1 text-sm sm:text-base animate-bounce">
                          🏆
                        </div>
                      )}

                      {/* Players on this tile */}
                      <div className="flex items-center justify-center gap-0.5 mt-auto flex-wrap min-h-[18px]">
                        {playersOnTile.map(p => (
                          <div
                            key={p.id}
                            title={`${p.name} (Tile ${num})`}
                            style={{ backgroundColor: p.color }}
                            className="w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-xs sm:text-sm shadow-md ring-1 ring-white animate-bounce shrink-0"
                          >
                            {p.avatar}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </React.Fragment>
            ))}
          </div>

          {/* Goal 100 Banner */}
          <div className="mt-3 text-center text-xs font-mono text-amber-300 font-bold bg-amber-950/60 p-2 rounded-xl border border-amber-500/40">
            ⭐ Reach Tile 100 to win! Ladders boost you up 🪜 • Chutes slide you down 🛝
          </div>
        </div>

        {/* Right Dashboard: Interactive Spinner & Players Info (Right 4 Cols) */}
        <div className="lg:col-span-4 space-y-4 flex flex-col justify-between">
          
          {/* Turn Announcement Banner */}
          <div className="p-4 rounded-3xl bg-slate-900 border-2 border-indigo-500/40 shadow-xl text-center space-y-2">
            <div className="flex items-center justify-center gap-2">
              <span className="text-2xl animate-bounce">{activePlayer?.avatar}</span>
              <span className="font-arcade text-sm text-white">
                {activePlayer?.name}'s Turn
              </span>
              {activePlayer?.isBot && (
                <span className="px-2 py-0.5 rounded-full bg-cyan-950 text-cyan-300 border border-cyan-500/40 text-[10px] font-mono font-bold animate-pulse">
                  AUTO-BOT
                </span>
              )}
            </div>
            <p className="text-xs text-indigo-200/90 font-medium">
              {bannerNotice}
            </p>
          </div>

          {/* Interactive Wheel Spinner - Numbers INSIDE the Color */}
          <div className="p-5 rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-950 border-2 border-amber-400/50 shadow-2xl flex flex-col items-center justify-center space-y-4">
            
            <div className="relative w-48 h-48 sm:w-56 sm:h-56 flex items-center justify-center">
              
              {/* Circular Spinner Wheel with Numbers drawn directly INSIDE each color slice */}
              <div 
                className="w-full h-full rounded-full border-4 border-amber-300 shadow-2xl relative overflow-hidden transition-transform ease-out"
                style={{ 
                  transform: `rotate(${spinnerAngle}deg)`,
                  transitionDuration: isSpinning ? '1.6s' : '0s'
                }}
              >
                <svg viewBox="0 0 200 200" className="w-full h-full">
                  <defs>
                    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
                      <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodColor="#000000" floodOpacity="0.6"/>
                    </filter>
                  </defs>

                  {/* 6 Colored Wedges with Numbers Inside */}
                  {WHEEL_SECTORS.map((sector, i) => {
                    const R = 98;
                    const startAngle = -30 + i * 60;
                    const endAngle = 30 + i * 60;
                    const midAngle = i * 60;

                    const radStart = (startAngle * Math.PI) / 180;
                    const radEnd = (endAngle * Math.PI) / 180;
                    const radMid = (midAngle * Math.PI) / 180;

                    const x1 = 100 + R * Math.sin(radStart);
                    const y1 = 100 - R * Math.cos(radStart);
                    const x2 = 100 + R * Math.sin(radEnd);
                    const y2 = 100 - R * Math.cos(radEnd);

                    const pathData = `M 100 100 L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${R} ${R} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;

                    // Number badge position located deeply inside the colored wedge (radius = 62)
                    const numX = 100 + 62 * Math.sin(radMid);
                    const numY = 100 - 62 * Math.cos(radMid);

                    return (
                      <g key={sector.num}>
                        {/* Colored Wedge */}
                        <path
                          d={pathData}
                          fill={sector.color}
                          stroke="#ffffff"
                          strokeWidth="1.5"
                        />

                        {/* Number Badge INSIDE the Color */}
                        <circle
                          cx={numX}
                          cy={numY}
                          r="15"
                          fill="rgba(0,0,0,0.45)"
                          stroke="#ffffff"
                          strokeWidth="2.5"
                        />

                        {/* Crisp Bold Number inside color */}
                        <text
                          x={numX}
                          y={numY + 1}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#ffffff"
                          fontWeight="900"
                          fontSize="17"
                          fontFamily="sans-serif"
                          filter="url(#shadow)"
                        >
                          {sector.num}
                        </text>
                      </g>
                    );
                  })}

                  {/* Center Wheel Hub */}
                  <circle cx="100" cy="100" r="18" fill="#0f172a" stroke="#fcd34d" strokeWidth="3" />
                  <circle cx="100" cy="100" r="8" fill="#f59e0b" />
                </svg>
              </div>

              {/* Fixed Top Needle Pointer pointing down at the top wedge */}
              <div className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none drop-shadow-xl">
                <div className="w-0 h-0 border-l-[12px] border-l-transparent border-r-[12px] border-r-transparent border-t-[24px] border-t-amber-400" />
                <div className="w-2.5 h-2.5 rounded-full bg-white -mt-1 shadow-md" />
              </div>
            </div>

            {/* Spin Button */}
            <button
              disabled={
                isSpinning ||
                isMoving ||
                !!winner ||
                (activePlayer?.isBot && (gameMode === 'vs_bot' || isOnline)) ||
                (isOnline && players.length > 1 && currentTurn !== onlinePlayerIndex && !activePlayer?.isBot)
              }
              onClick={() => handleSpinWheel()}
              className={`w-full py-3.5 px-4 rounded-2xl font-arcade text-sm uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 transition-all active:scale-95 ${
                isSpinning || isMoving || !!winner
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
                  : activePlayer?.isBot
                  ? 'bg-indigo-950/80 text-cyan-300 border border-cyan-500/40 animate-pulse'
                  : isOnline && players.length > 1 && currentTurn !== onlinePlayerIndex
                  ? 'bg-slate-800 text-slate-400 cursor-not-allowed border border-slate-700'
                  : 'bg-gradient-to-r from-amber-400 via-orange-500 to-yellow-400 hover:from-amber-300 text-slate-950 font-bold shadow-amber-500/30'
              }`}
            >
              {isSpinning ? (
                <>
                  <Sparkles className="w-4 h-4 animate-spin" />
                  Spinning Wheel...
                </>
              ) : isMoving ? (
                <>Hopping Squares...</>
              ) : activePlayer?.isBot ? (
                <>
                  <Bot className="w-4 h-4 text-cyan-400 animate-bounce" />
                  Bot Auto-Spinning...
                </>
              ) : isOnline && players.length > 1 && currentTurn !== onlinePlayerIndex ? (
                <>Waiting for {activePlayer?.name}...</>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  Spin Wheel (1-6)
                </>
              )}
            </button>

            {lastSpinResult && (
              <div className="px-4 py-1.5 rounded-xl bg-amber-400/20 border border-amber-400/50 text-amber-300 text-xs font-mono font-bold flex items-center gap-2">
                <span>Result:</span>
                <span className="w-6 h-6 rounded-full bg-amber-400 text-slate-950 font-black flex items-center justify-center text-sm">
                  {lastSpinResult}
                </span>
                <span>Steps!</span>
              </div>
            )}
          </div>

          {/* Players Standing List */}
          <div className="p-4 rounded-3xl bg-slate-900 border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-arcade text-slate-400 pb-1 border-b border-slate-800">
              <span>PLAYERS</span>
              <span>TILE POSITION</span>
            </div>

            <div className="space-y-2">
              {players.map((p, idx) => {
                const isCurrent = idx === currentTurn;
                return (
                  <div
                    key={p.id}
                    className={`p-2.5 rounded-2xl border flex items-center justify-between transition-all ${
                      isCurrent 
                        ? 'bg-indigo-950/80 border-indigo-400 ring-1 ring-indigo-300' 
                        : 'bg-slate-950/70 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div 
                        className="w-8 h-8 rounded-xl flex items-center justify-center text-base shadow"
                        style={{ backgroundColor: p.color }}
                      >
                        {p.avatar}
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <span>{p.name}</span>
                          {p.isBot && (
                            <span className="text-[9px] bg-cyan-950 text-cyan-300 border border-cyan-500/30 px-1.5 py-0.5 rounded font-mono font-bold">
                              BOT
                            </span>
                          )}
                          {isCurrent && (
                            <span className="text-[9px] bg-amber-400 text-slate-950 font-bold px-1.5 py-0.2 rounded animate-pulse">
                              TURN
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {p.position === 1 ? 'Start Line' : `Square ${p.position} / 100`}
                        </span>
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="font-arcade text-sm font-bold text-amber-300">
                        {p.position}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>

      </div>

      {/* Winner Modal */}
      {winner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-md bg-slate-900 border-2 border-amber-400 rounded-3xl p-6 text-center space-y-4 shadow-2xl">
            <Trophy className="w-16 h-16 text-amber-400 mx-auto animate-bounce" />
            <div className="space-y-1">
              <span className="text-xs uppercase tracking-widest font-mono text-amber-400 font-bold">
                CHUTES & LADDERS CHAMPION!
              </span>
              <h3 className="font-arcade text-2xl sm:text-3xl text-white">
                ({winner.name} won!)
              </h3>
            </div>
            <p className="text-xs text-slate-300 font-mono">
              Successfully climbed ladders, avoided slippery chutes, and reached Square 100!
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={() => handleResetBoard(true)}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 text-slate-950 font-bold text-xs uppercase tracking-wider shadow-lg shadow-amber-500/30 transition active:scale-95 flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                Play Again
              </button>
              <button
                onClick={() => { sound.playButton(); onExit(); }}
                className="px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs uppercase tracking-wider transition active:scale-95"
              >
                Exit Game
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
