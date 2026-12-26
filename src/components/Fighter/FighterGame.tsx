import React, { useRef, useEffect, useState, useCallback } from 'react';
import confetti from 'canvas-confetti';
import { 
  Play, RotateCcw, Volume2, Shield, Flame, Zap, Swords, 
  Bot, Users, Trophy, Radio, ArrowLeft, Check, Sparkles
} from 'lucide-react';
import { 
  CharacterInfo, FighterEntity, FighterInputState, Projectile, 
  Particle, HitEffect, RoomPlayer, UserProfile, ChatMessage 
} from '../../types';
import { FIGHTER_CHARACTERS, FIGHTER_ARENAS } from '../../data/characters';
import { sound } from '../../services/audio';
import { socket } from '../../services/socket';
import { ChatAndTaunts } from '../ChatAndTaunts';

interface FighterGameProps {
  userProfile: UserProfile;
  onUpdateStats: (type: 'fighter', won: boolean) => void;
  onlineRoomId?: string | null;
  onlinePlayerIndex?: number;
  onlinePlayers?: RoomPlayer[];
  onExitOnline?: () => void;
}

const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 450;
const GROUND_Y = 370;
const GRAVITY = 0.65;
const ROUND_TIME_LIMIT = 60; // seconds

export const FighterGame: React.FC<FighterGameProps> = ({
  userProfile,
  onUpdateStats,
  onlineRoomId = null,
  onlinePlayerIndex = 0,
  onlinePlayers = [],
  onExitOnline,
}) => {
  const isOnline = !!onlineRoomId;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Match Configuration & Selection
  const [gameMode, setGameMode] = useState<'ai' | 'local'>(isOnline ? 'local' : 'ai');
  const [aiDifficulty, setAiDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [selectedArena, setSelectedArena] = useState(FIGHTER_ARENAS[0]);
  const [p1Char, setP1Char] = useState<CharacterInfo>(FIGHTER_CHARACTERS[0]);
  const [p2Char, setP2Char] = useState<CharacterInfo>(FIGHTER_CHARACTERS[1]);
  const [isCharSelectOpen, setIsCharSelectOpen] = useState(true);
  const [onlineReady, setOnlineReady] = useState(false);
  const [opponentReady, setOpponentReady] = useState(false);
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);

  // Match status
  const [matchState, setMatchState] = useState<'countdown' | 'fighting' | 'round_over' | 'match_over'>('countdown');
  const [roundNumber, setRoundNumber] = useState(1);
  const [roundTimer, setRoundTimer] = useState(ROUND_TIME_LIMIT);
  const [announcement, setAnnouncement] = useState('ROUND 1');
  const [p1RoundsWon, setP1RoundsWon] = useState(0);
  const [p2RoundsWon, setP2RoundsWon] = useState(0);
  const [matchWinner, setMatchWinner] = useState<number | null>(null);
  const [onlineMessages, setOnlineMessages] = useState<ChatMessage[]>([]);

  // Refs to avoid stale closures in animation loop and timeouts
  const p1CharRef = useRef(p1Char);
  const p2CharRef = useRef(p2Char);
  const p1RoundsWonRef = useRef(p1RoundsWon);
  const p2RoundsWonRef = useRef(p2RoundsWon);
  const roundNumberRef = useRef(roundNumber);
  const matchStateRef = useRef(matchState);
  const onUpdateStatsRef = useRef(onUpdateStats);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  p1CharRef.current = p1Char;
  p2CharRef.current = p2Char;
  p1RoundsWonRef.current = p1RoundsWon;
  p2RoundsWonRef.current = p2RoundsWon;
  roundNumberRef.current = roundNumber;
  matchStateRef.current = matchState;
  onUpdateStatsRef.current = onUpdateStats;

  const clearScheduledTimers = useCallback(() => {
    timersRef.current.forEach(t => clearTimeout(t));
    timersRef.current = [];
  }, []);

  useEffect(() => clearScheduledTimers, [clearScheduledTimers]);

  // Health & Meter for HUD
  const [hudState, setHudState] = useState({
    p1Hp: 100,
    p1MaxHp: 100,
    p1Meter: 0,
    p2Hp: 100,
    p2MaxHp: 100,
    p2Meter: 0,
    p1Combo: 0,
    p2Combo: 0,
  });

  // Game Engine Refs (Mutable for 60fps loop)
  const engineRef = useRef({
    p1: null as FighterEntity | null,
    p2: null as FighterEntity | null,
    projectiles: [] as Projectile[],
    particles: [] as Particle[],
    hitEffects: [] as HitEffect[],
    p1Inputs: { left: false, right: false, up: false, down: false, lightAttack: false, heavyAttack: false, special: false, superAttack: false, block: false } as FighterInputState,
    p2Inputs: { left: false, right: false, up: false, down: false, lightAttack: false, heavyAttack: false, special: false, superAttack: false, block: false } as FighterInputState,
    shake: 0,
    slowMotion: 1,
    frameCount: 0,
    isRunning: false,
    lastAiDecision: 0,
    aiCooldown: 0,
  });

  // Initialize Fighter Entity
  const createFighter = useCallback((id: number, char: CharacterInfo, startX: number, facing: 'left' | 'right'): FighterEntity => {
    return {
      id,
      charId: char.id,
      x: startX,
      y: GROUND_Y - 90,
      vx: 0,
      vy: 0,
      width: 48,
      height: 90,
      facing,
      hp: 100,
      maxHp: 100,
      meter: 0,
      maxMeter: 100,
      isGrounded: true,
      isCrouching: false,
      isBlocking: false,
      isAttacking: false,
      attackType: null,
      attackTimer: 0,
      hitStun: 0,
      comboCount: 0,
      roundsWon: 0,
    };
  }, []);

  // Reset for new round
  const resetRound = useCallback((round: number) => {
    clearScheduledTimers();
    const e = engineRef.current;
    e.p1 = createFighter(0, p1CharRef.current, 180, 'right');
    e.p2 = createFighter(1, p2CharRef.current, 580, 'left');
    e.projectiles = [];
    e.particles = [];
    e.hitEffects = [];
    e.shake = 0;
    e.slowMotion = 1;

    setRoundNumber(round);
    roundNumberRef.current = round;
    setRoundTimer(ROUND_TIME_LIMIT);
    setMatchState('countdown');
    matchStateRef.current = 'countdown';
    setAnnouncement(`ROUND ${round}`);
    sound.playCountdown(false);

    setHudState({
      p1Hp: 100,
      p1MaxHp: 100,
      p1Meter: 0,
      p2Hp: 100,
      p2MaxHp: 100,
      p2Meter: 0,
      p1Combo: 0,
      p2Combo: 0,
    });

    // Countdown sequence
    const t1 = setTimeout(() => {
      setAnnouncement('READY...');
      sound.playCountdown(false);
    }, 900);

    const t2 = setTimeout(() => {
      setAnnouncement('FIGHT!');
      sound.playFightSound();
      setMatchState('fighting');
      matchStateRef.current = 'fighting';
      const t3 = setTimeout(() => setAnnouncement(''), 700);
      timersRef.current.push(t3);
    }, 1800);

    timersRef.current.push(t1, t2);
  }, [createFighter, clearScheduledTimers]);

  // Round Win & Match Finish helpers (stable via refs)
  const finishMatch = useCallback((winnerId: number) => {
    clearScheduledTimers();
    setMatchState('match_over');
    matchStateRef.current = 'match_over';
    setMatchWinner(winnerId);
    confetti({ particleCount: 120, spread: 80, origin: { y: 0.5 } });

    const isMeWinner = isOnline ? winnerId === onlinePlayerIndex : winnerId === 0;
    onUpdateStatsRef.current('fighter', isMeWinner);
  }, [clearScheduledTimers, isOnline, onlinePlayerIndex]);

  const handleRoundWin = useCallback((winnerId: number, broadcast = true) => {
    if (matchStateRef.current === 'round_over' || matchStateRef.current === 'match_over') return;
    clearScheduledTimers();
    const winnerName = winnerId === 0 ? p1CharRef.current.name : p2CharRef.current.name;
    setMatchState('round_over');
    matchStateRef.current = 'round_over';
    setAnnouncement(`K.O.! ${winnerName} WINS!`);
    sound.playWin();

    if (broadcast && isOnline && onlineRoomId) {
      socket.send('game_action', {
        roomId: onlineRoomId,
        action: 'fighter_event',
        data: { type: 'round_win', payload: { winnerId } }
      });
    }

    if (winnerId === 0) {
      const nextRounds = p1RoundsWonRef.current + 1;
      p1RoundsWonRef.current = nextRounds;
      setP1RoundsWon(nextRounds);
      if (nextRounds >= 2) {
        finishMatch(0);
        return;
      }
    } else {
      const nextRounds = p2RoundsWonRef.current + 1;
      p2RoundsWonRef.current = nextRounds;
      setP2RoundsWon(nextRounds);
      if (nextRounds >= 2) {
        finishMatch(1);
        return;
      }
    }

    const nextRoundNum = roundNumberRef.current + 1;
    const t = setTimeout(() => {
      resetRound(nextRoundNum);
    }, 2500);
    timersRef.current.push(t);
  }, [clearScheduledTimers, finishMatch, isOnline, onlineRoomId, resetRound]);

  // Online Character sync & ready
  useEffect(() => {
    if (!isOnline || !onlineRoomId) return;

    socket.send('request_room_state', { roomId: onlineRoomId });

    const applyPlayerRoster = (playersList: RoomPlayer[]) => {
      if (!Array.isArray(playersList)) return;
      const p1Info = playersList.find(p => p.playerIndex === 0);
      const p2Info = playersList.find(p => p.playerIndex === 1);
      if (p1Info?.character) {
        const c1 = FIGHTER_CHARACTERS.find(c => c.id === p1Info.character);
        if (c1) setP1Char(c1);
      }
      if (p2Info?.character) {
        const c2 = FIGHTER_CHARACTERS.find(c => c.id === p2Info.character);
        if (c2) setP2Char(c2);
      }
      const oppInfo = onlinePlayerIndex === 0 ? p2Info : p1Info;
      if (oppInfo) setOpponentReady(!!oppInfo.ready);
    };

    const unbindRoomState = socket.on('fighter_room_state', (data: { players: RoomPlayer[] }) => {
      applyPlayerRoster(data.players);
    });

    const unbindChar = socket.on('fighter_character_selected', (data: { playerId: string; playerIndex?: number; character: string }) => {
      const char = FIGHTER_CHARACTERS.find(c => c.id === data.character);
      if (!char) return;
      const senderIdx = typeof data.playerIndex === 'number' ? data.playerIndex : (onlinePlayerIndex === 0 ? 1 : 0);
      if (senderIdx === 0) setP1Char(char);
      else setP2Char(char);
    });

    const unbindReady = socket.on('fighter_ready_status', (data: { playerId: string; playerIndex?: number; players?: RoomPlayer[]; allReady: boolean }) => {
      if (data.players) applyPlayerRoster(data.players);
      if (typeof data.playerIndex === 'number' && data.playerIndex !== onlinePlayerIndex) {
        setOpponentReady(true);
      }
      if (data.allReady) {
        setOpponentReady(true);
        setOnlineReady(true);
        setIsCharSelectOpen(false);
        setP1RoundsWon(0);
        setP2RoundsWon(0);
        p1RoundsWonRef.current = 0;
        p2RoundsWonRef.current = 0;
        setMatchWinner(null);
        resetRound(1);
      }
    });

    const unbindRoundRestart = socket.on('fighter_round_restart', (data: { round?: number; resetScores?: boolean }) => {
      if (data.resetScores) {
        setP1RoundsWon(0);
        setP2RoundsWon(0);
        p1RoundsWonRef.current = 0;
        p2RoundsWonRef.current = 0;
        setMatchWinner(null);
      }
      setIsCharSelectOpen(false);
      resetRound(data.round || 1);
    });

    const unbindSync = socket.on('fighter_sync', (data: { p: Partial<FighterEntity>; id: number }) => {
      const e = engineRef.current;
      if (data.id === onlinePlayerIndex) return;
      const target = data.id === 0 ? e.p1 : e.p2;
      if (target && data.p) {
        const { hp: _ignoredHp, maxHp: _ignoredMaxHp, ...safeState } = data.p;
        Object.assign(target, safeState);
      }
    });

    const unbindEvents = socket.on('fighter_event', (evt: { type: string; payload: any }) => {
      const e = engineRef.current;
      if (evt.type === 'projectile') {
        e.projectiles.push(evt.payload);
        if (evt.payload?.radius >= 30) {
          sound.playSuper();
          e.shake = 10;
          const shooterChar = evt.payload.ownerId === 0 ? p1CharRef.current : p2CharRef.current;
          setAnnouncement(`${shooterChar.name}: ${shooterChar.superName}!`);
          const t = setTimeout(() => setAnnouncement(''), 1200);
          timersRef.current.push(t);
        } else {
          sound.playSpecial();
        }
      } else if (evt.type === 'hit') {
        const { x, y, damage, isBlocked, targetId, targetHp, attackerId, attackerMeter, targetMeter, hitStun, knockbackVx } = evt.payload;
        if (isBlocked) {
          sound.playBlock();
        } else {
          damage > 20 ? sound.playSuper() : sound.playKick();
          e.shake = damage > 20 ? 8 : 5;
        }
        createHitParticles(x, y, isBlocked ? '#67e8f9' : '#f43f5e', isBlocked ? 6 : 14);

        const target = targetId === 0 ? e.p1 : e.p2;
        const attacker = attackerId === 0 ? e.p1 : e.p2;
        if (target && typeof targetHp === 'number') {
          target.hp = Math.max(0, Math.min(target.hp, targetHp));
          if (typeof targetMeter === 'number') target.meter = targetMeter;
          if (typeof hitStun === 'number') target.hitStun = hitStun;
          if (typeof knockbackVx === 'number') target.vx = knockbackVx;
        }
        if (attacker && typeof attackerMeter === 'number') {
          attacker.meter = attackerMeter;
        }
      } else if (evt.type === 'round_win') {
        handleRoundWin(evt.payload.winnerId, false);
      } else if (evt.type === 'round_draw') {
        if (matchStateRef.current !== 'round_over' && matchStateRef.current !== 'match_over') {
          setMatchState('round_over');
          matchStateRef.current = 'round_over';
          setAnnouncement('TIME OVER - DRAW!');
          const nextRoundNum = roundNumberRef.current + 1;
          const t = setTimeout(() => resetRound(nextRoundNum), 2200);
          timersRef.current.push(t);
        }
      }
    });

    const unbindPlayerLeft = socket.on('player_left', () => {
      setOpponentReady(false);
    });

    const unbindChat = socket.on('chat_message', (msg: ChatMessage) => {
      setOnlineMessages(prev => [...prev.slice(-20), msg]);
    });

    return () => {
      unbindRoomState();
      unbindChar();
      unbindReady();
      unbindRoundRestart();
      unbindSync();
      unbindEvents();
      unbindPlayerLeft();
      unbindChat();
    };
  }, [isOnline, onlineRoomId, onlinePlayerIndex, resetRound, handleRoundWin]);

  // Handle Character Pick & Confirm
  const handleSelectCharacter = (char: CharacterInfo, playerNum: 1 | 2) => {
    sound.playMove();
    if (playerNum === 1) {
      setP1Char(char);
    } else {
      setP2Char(char);
    }
    if (isOnline && onlineRoomId) {
      socket.send('game_action', {
        roomId: onlineRoomId,
        action: 'character_select',
        data: { character: char.id }
      });
    }
  };

  const handleConfirmReady = () => {
    sound.playFightSound();
    if (isOnline && onlineRoomId) {
      const myChar = onlinePlayerIndex === 1 ? p2Char : p1Char;
      setOnlineReady(true);
      socket.send('game_action', {
        roomId: onlineRoomId,
        action: 'player_ready',
        data: { ready: true, character: myChar.id }
      });
    } else {
      setIsCharSelectOpen(false);
      resetRound(1);
    }
  };

  const handleOnlineOrLocalRestart = (resetScores = true) => {
    sound.playFightSound();
    if (isOnline && onlineRoomId) {
      socket.send('game_action', {
        roomId: onlineRoomId,
        action: 'fighter_round_restart',
        data: { round: 1, resetScores },
      });
    } else {
      if (resetScores) {
        setP1RoundsWon(0);
        setP2RoundsWon(0);
        p1RoundsWonRef.current = 0;
        p2RoundsWonRef.current = 0;
        setMatchWinner(null);
      }
      resetRound(1);
    }
  };

  // Particle Generators
  const createHitParticles = (x: number, y: number, color: string, count: number = 8) => {
    const e = engineRef.current;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 5;
      e.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1,
        size: 3 + Math.random() * 4,
        color,
        alpha: 1,
        decay: 0.04 + Math.random() * 0.04,
      });
    }
  };

  // Keyboard controls listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isCharSelectOpen) return;
      const inputs = engineRef.current;
      const key = e.key.toLowerCase();

      // Prevent window scroll on game keys
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'w', 's', 'a', 'd'].includes(key)) {
        e.preventDefault();
      }

      // Player 1 (or Online Player) Controls
      const targetP1 = isOnline && onlinePlayerIndex === 1 ? inputs.p2Inputs : inputs.p1Inputs;

      if (key === 'a' || (isOnline && onlinePlayerIndex === 1 ? key === 'arrowleft' : false)) targetP1.left = true;
      if (key === 'd' || (isOnline && onlinePlayerIndex === 1 ? key === 'arrowright' : false)) targetP1.right = true;
      if (key === 'w' || (isOnline && onlinePlayerIndex === 1 ? key === 'arrowup' : false)) targetP1.up = true;
      if (key === 's' || (isOnline && onlinePlayerIndex === 1 ? key === 'arrowdown' : false)) targetP1.down = true;

      // Attacks
      if (key === 'f' || key === 'j') targetP1.lightAttack = true;
      if (key === 'g' || key === 'k') targetP1.heavyAttack = true;
      if (key === 'h' || key === 'l') targetP1.special = true;
      if (key === 'v' || key === ' ') targetP1.superAttack = true;
      if (key === 'b' || key === 'shift') targetP1.block = true;

      // Local Player 2 Controls (when not online)
      if (!isOnline && gameMode === 'local') {
        const targetP2 = inputs.p2Inputs;
        if (key === 'arrowleft') targetP2.left = true;
        if (key === 'arrowright') targetP2.right = true;
        if (key === 'arrowup') targetP2.up = true;
        if (key === 'arrowdown') targetP2.down = true;
        if (key === '1' || key === 'u') targetP2.lightAttack = true;
        if (key === '2' || key === 'i') targetP2.heavyAttack = true;
        if (key === '3' || key === 'o') targetP2.special = true;
        if (key === '4' || key === 'p') targetP2.superAttack = true;
        if (key === '0' || key === '/') targetP2.block = true;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const inputs = engineRef.current;
      const key = e.key.toLowerCase();
      const targetP1 = isOnline && onlinePlayerIndex === 1 ? inputs.p2Inputs : inputs.p1Inputs;

      if (key === 'a' || (isOnline && onlinePlayerIndex === 1 ? key === 'arrowleft' : false)) targetP1.left = false;
      if (key === 'd' || (isOnline && onlinePlayerIndex === 1 ? key === 'arrowright' : false)) targetP1.right = false;
      if (key === 'w' || (isOnline && onlinePlayerIndex === 1 ? key === 'arrowup' : false)) targetP1.up = false;
      if (key === 's' || (isOnline && onlinePlayerIndex === 1 ? key === 'arrowdown' : false)) targetP1.down = false;

      if (key === 'f' || key === 'j') targetP1.lightAttack = false;
      if (key === 'g' || key === 'k') targetP1.heavyAttack = false;
      if (key === 'h' || key === 'l') targetP1.special = false;
      if (key === 'v' || key === ' ') targetP1.superAttack = false;
      if (key === 'b' || key === 'shift') targetP1.block = false;

      if (!isOnline && gameMode === 'local') {
        const targetP2 = inputs.p2Inputs;
        if (key === 'arrowleft') targetP2.left = false;
        if (key === 'arrowright') targetP2.right = false;
        if (key === 'arrowup') targetP2.up = false;
        if (key === 'arrowdown') targetP2.down = false;
        if (key === '1' || key === 'u') targetP2.lightAttack = false;
        if (key === '2' || key === 'i') targetP2.heavyAttack = false;
        if (key === '3' || key === 'o') targetP2.special = false;
        if (key === '4' || key === 'p') targetP2.superAttack = false;
        if (key === '0' || key === '/') targetP2.block = false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [isCharSelectOpen, isOnline, onlinePlayerIndex, gameMode]);

  // Round Timer countdown
  useEffect(() => {
    if (matchState !== 'fighting') return;
    const interval = setInterval(() => {
      setRoundTimer(t => {
        if (t <= 1) {
          handleTimeOut();
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [matchState]);

  const handleTimeOut = () => {
    const e = engineRef.current;
    if (!e.p1 || !e.p2) return;
    if (isOnline && onlinePlayerIndex !== 0) return; // Host resolves timeout
    if (e.p1.hp > e.p2.hp) {
      handleRoundWin(0, true);
    } else if (e.p2.hp > e.p1.hp) {
      handleRoundWin(1, true);
    } else {
      setMatchState('round_over');
      matchStateRef.current = 'round_over';
      setAnnouncement('TIME OVER - DRAW!');
      if (isOnline && onlineRoomId) {
        socket.send('game_action', {
          roomId: onlineRoomId,
          action: 'fighter_event',
          data: { type: 'round_draw', payload: {} }
        });
      }
      const nextRoundNum = roundNumberRef.current + 1;
      const t = setTimeout(() => resetRound(nextRoundNum), 2200);
      timersRef.current.push(t);
    }
  };

  // AI Logic Execution
  const updateAiBot = (p1: FighterEntity, p2: FighterEntity, inputs: FighterInputState, char: CharacterInfo) => {
    const e = engineRef.current;

    const dist = Math.abs(p2.x - p1.x);
    const facingP1 = p1.x < p2.x ? 'left' : 'right';
    p2.facing = facingP1;

    // Reaction interval based on difficulty
    const reactionDelay = aiDifficulty === 'hard' ? 6 : aiDifficulty === 'medium' ? 14 : 26;

    if (e.frameCount % reactionDelay === 0) {
      // Clear inputs
      inputs.left = false;
      inputs.right = false;
      inputs.up = false;
      inputs.down = false;
      inputs.lightAttack = false;
      inputs.heavyAttack = false;
      inputs.special = false;
      inputs.superAttack = false;
      inputs.block = false;

      // React to player super or special (Block)
      if ((p1.attackType === 'special' || p1.attackType === 'super') && Math.random() < (aiDifficulty === 'hard' ? 0.9 : 0.6)) {
        inputs.block = true;
        return;
      }

      // Close combat range (< 80px)
      if (dist < 85) {
        // Can fire Super if meter full?
        if (p2.meter >= 100 && Math.random() < 0.8) {
          inputs.superAttack = true;
        } 
        // Can throw Special?
        else if (Math.random() < 0.25) {
          inputs.special = true;
        }
        // Attack or block
        else if (Math.random() < 0.5) {
          inputs.lightAttack = true;
        } else if (Math.random() < 0.4) {
          inputs.heavyAttack = true;
        } else {
          inputs.block = true;
        }
      } 
      // Mid-range (80 - 240px)
      else if (dist < 260) {
        // Approach or Special
        if (Math.random() < 0.35) {
          inputs.special = true;
        } else if (Math.random() < 0.25) {
          inputs.up = true; // jump attack
          inputs.heavyAttack = true;
        } else {
          // Walk toward player
          if (p1.x < p2.x) inputs.left = true;
          else inputs.right = true;
        }
      } 
      // Far range (> 260px)
      else {
        // Fire projectiles or dash forward
        if (Math.random() < 0.4) {
          inputs.special = true;
        } else {
          if (p1.x < p2.x) inputs.left = true;
          else inputs.right = true;
        }
      }
    }
  };

  // Main 60FPS Game Loop
  useEffect(() => {
    let animationFrameId: number;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Initialize fighter sprites in background without starting countdown while char select is open
    if (!engineRef.current.p1) {
      engineRef.current.p1 = createFighter(0, p1CharRef.current, 180, 'right');
      engineRef.current.p2 = createFighter(1, p2CharRef.current, 580, 'left');
    }

    const render = () => {
      const e = engineRef.current;
      e.frameCount++;
      const p1 = e.p1;
      const p2 = e.p2;

      // 1. Logic Update (if fighting)
      if (matchState === 'fighting' && p1 && p2) {
        // Run AI if applicable
        if (!isOnline && gameMode === 'ai') {
          updateAiBot(p1, p2, e.p2Inputs, p2Char);
        }

        // Process Fighter Movement & Actions for both players
        [
          { entity: p1, inputs: e.p1Inputs, char: p1Char, opponent: p2 },
          { entity: p2, inputs: e.p2Inputs, char: p2Char, opponent: p1 },
        ].forEach(({ entity, inputs, char, opponent }) => {
          // Facing direction
          if (!entity.isAttacking && entity.hitStun <= 0) {
            entity.facing = entity.x < opponent.x ? 'right' : 'left';
          }

          // Hitstun decrement
          if (entity.hitStun > 0) {
            entity.hitStun--;
            inputs.block = false;
          }

          // Blocking state
          entity.isBlocking = inputs.block && entity.hitStun <= 0;

          // Horizontal movement
          if (!entity.isAttacking && entity.hitStun <= 0) {
            if (inputs.left) {
              entity.vx = -char.speed;
            } else if (inputs.right) {
              entity.vx = char.speed;
            } else {
              entity.vx *= 0.7; // friction
            }

            // Jump
            if (inputs.up && entity.isGrounded) {
              entity.vy = -14;
              entity.isGrounded = false;
              sound.playKick();
            }

            // Crouch
            entity.isCrouching = inputs.down && entity.isGrounded;
          } else {
            entity.vx *= 0.85;
          }

          // Gravity & physics
          entity.vy += GRAVITY;
          entity.x += entity.vx;
          entity.y += entity.vy;

          // Ground collision
          if (entity.y >= GROUND_Y - entity.height) {
            entity.y = GROUND_Y - entity.height;
            entity.vy = 0;
            entity.isGrounded = true;
          }

          // Stage boundary limits
          if (entity.x < 30) entity.x = 30;
          if (entity.x > CANVAS_WIDTH - entity.width - 30) entity.x = CANVAS_WIDTH - entity.width - 30;

          // Attack Handling
          if (!entity.isAttacking && entity.hitStun <= 0) {
            // Super Attack
            if (inputs.superAttack && entity.meter >= 100) {
              entity.meter = 0;
              entity.isAttacking = true;
              entity.attackType = 'super';
              entity.attackTimer = 35;
              sound.playSuper();
              e.shake = 12;
              setAnnouncement(`${char.name}: ${char.superName}!`);
              setTimeout(() => setAnnouncement(''), 1200);

              // Cinematic burst projectile / slash
              const superProj: Projectile = {
                id: 'super_' + Math.random(),
                ownerId: entity.id,
                x: entity.facing === 'right' ? entity.x + entity.width : entity.x,
                y: entity.y + 20,
                vx: entity.facing === 'right' ? 14 : -14,
                vy: 0,
                radius: 35,
                damage: 38,
                color: char.accentColor,
                trailColor: char.color,
                duration: 60,
              };
              e.projectiles.push(superProj);
              if (isOnline && entity.id === onlinePlayerIndex && onlineRoomId) {
                socket.send('game_action', {
                  roomId: onlineRoomId,
                  action: 'fighter_event',
                  data: { type: 'projectile', payload: superProj }
                });
              }
            }
            // Special Projectile
            else if (inputs.special) {
              entity.isAttacking = true;
              entity.attackType = 'special';
              entity.attackTimer = 22;
              sound.playSpecial();

              e.projectiles.push({
                id: 'spec_' + Math.random(),
                ownerId: entity.id,
                x: entity.facing === 'right' ? entity.x + entity.width + 10 : entity.x - 10,
                y: entity.y + 30,
                vx: entity.facing === 'right' ? 8.5 : -8.5,
                vy: 0,
                radius: 14,
                damage: 16,
                color: char.color,
                trailColor: char.accentColor,
                duration: 90,
              });

              if (isOnline && entity.id === onlinePlayerIndex) {
                socket.send('game_action', {
                  roomId: onlineRoomId,
                  action: 'fighter_event',
                  data: {
                    type: 'projectile',
                    payload: e.projectiles[e.projectiles.length - 1]
                  }
                });
              }
            }
            // Heavy Attack
            else if (inputs.heavyAttack) {
              entity.isAttacking = true;
              entity.attackType = 'heavy';
              entity.attackTimer = 16;
              sound.playWhoosh();
              sound.playKick();
            }
            // Light Attack
            else if (inputs.lightAttack) {
              entity.isAttacking = true;
              entity.attackType = 'light';
              entity.attackTimer = 10;
              sound.playPunch();
            }
          }

          // Attack Timer & Hitbox collision check
          if (entity.isAttacking) {
            entity.attackTimer--;

            // Hit window (active frames)
            if (entity.attackTimer === 6 || entity.attackTimer === 8) {
              const reach = entity.attackType === 'heavy' ? 75 : 55;
              const attackBoxX = entity.facing === 'right' ? entity.x + entity.width : entity.x - reach;
              const inRange = opponent.x + opponent.width > attackBoxX && opponent.x < attackBoxX + reach;
              const inHeight = Math.abs(opponent.y - entity.y) < 60;

              if (inRange && inHeight && opponent.hitStun <= 2) {
                if (isOnline && entity.id !== onlinePlayerIndex) {
                  // Remote attacker sends authoritative hit event
                } else {
                  // Determine damage & meter
                  let dmg = entity.attackType === 'heavy' ? 14 : 8;
                  const blocked = opponent.isBlocking;
                  const knockbackVx = blocked ? (entity.facing === 'right' ? 5 : -5) : (entity.facing === 'right' ? 9 : -9);
                  const hitStun = blocked ? 0 : (entity.attackType === 'heavy' ? 18 : 10);

                  if (blocked) {
                    dmg = Math.floor(dmg * 0.2);
                    sound.playBlock();
                    opponent.vx = knockbackVx;
                  } else {
                    opponent.hitStun = hitStun;
                    opponent.vx = knockbackVx;
                    entity.comboCount++;
                    sound.playPunch();
                    e.shake = 5;
                  }

                  opponent.hp = Math.max(0, opponent.hp - dmg);
                  entity.meter = Math.min(100, entity.meter + (dmg * 1.5));
                  opponent.meter = Math.min(100, opponent.meter + dmg);

                  createHitParticles(
                    opponent.x + opponent.width / 2,
                    opponent.y + 30,
                    blocked ? '#38bdf8' : char.color,
                    blocked ? 6 : 14
                  );

                  // Online sync hit authoritatively
                  if (isOnline && onlineRoomId) {
                    socket.send('game_action', {
                      roomId: onlineRoomId,
                      action: 'fighter_event',
                      data: {
                        type: 'hit',
                        payload: {
                          x: opponent.x + opponent.width / 2,
                          y: opponent.y + 30,
                          damage: dmg,
                          isBlocked: blocked,
                          targetId: opponent.id,
                          attackerId: entity.id,
                          targetHp: opponent.hp,
                          attackerMeter: entity.meter,
                          targetMeter: opponent.meter,
                          hitStun,
                          knockbackVx,
                        }
                      }
                    });
                  }

                  // Check KO
                  if (opponent.hp <= 0) {
                    handleRoundWin(entity.id, true);
                  }
                }
              }
            }

            if (entity.attackTimer <= 0) {
              entity.isAttacking = false;
              entity.attackType = null;
            }
          }
        });

        // 2. Projectiles Update
        for (let i = e.projectiles.length - 1; i >= 0; i--) {
          const proj = e.projectiles[i];
          proj.x += proj.vx;
          proj.y += proj.vy;
          proj.duration--;

          // Trail particles
          e.particles.push({
            x: proj.x,
            y: proj.y,
            vx: -proj.vx * 0.15 + (Math.random() - 0.5) * 2,
            vy: (Math.random() - 0.5) * 2,
            size: proj.radius * 0.45,
            color: proj.trailColor,
            alpha: 0.8,
            decay: 0.08,
          });

          // Check hit against opponent
          const target = proj.ownerId === 0 ? p2 : p1;
          const targetChar = proj.ownerId === 0 ? p2Char : p1Char;
          const hitTarget = 
            proj.x > target.x && 
            proj.x < target.x + target.width && 
            proj.y > target.y && 
            proj.y < target.y + target.height;

          if (hitTarget) {
            if (isOnline && proj.ownerId !== onlinePlayerIndex) {
              // Just despawn locally; owner sends authoritative hit event
              createHitParticles(proj.x, proj.y, proj.color, 8);
              e.projectiles.splice(i, 1);
              continue;
            }

            let dmg = proj.damage;
            const blocked = target.isBlocking;
            const knockbackVx = proj.vx > 0 ? 8 : -8;
            const hitStun = blocked ? 0 : 20;

            if (blocked) {
              dmg = Math.floor(dmg * 0.2);
              sound.playBlock();
            } else {
              target.hitStun = hitStun;
              target.vx = knockbackVx;
              sound.playLaserClash();
              e.shake = 7;
            }

            target.hp = Math.max(0, target.hp - dmg);
            const owner = proj.ownerId === 0 ? p1 : p2;
            owner.meter = Math.min(100, owner.meter + dmg);

            createHitParticles(proj.x, proj.y, blocked ? '#38bdf8' : proj.color, 16);
            e.projectiles.splice(i, 1);

            if (isOnline && onlineRoomId) {
              socket.send('game_action', {
                roomId: onlineRoomId,
                action: 'fighter_event',
                data: {
                  type: 'hit',
                  payload: {
                    x: proj.x,
                    y: proj.y,
                    damage: dmg,
                    isBlocked: blocked,
                    targetId: target.id,
                    attackerId: owner.id,
                    targetHp: target.hp,
                    attackerMeter: owner.meter,
                    targetMeter: target.meter,
                    hitStun,
                    knockbackVx,
                  }
                }
              });
            }

            if (target.hp <= 0) {
              handleRoundWin(proj.ownerId, true);
            }
            continue;
          }

          // Offscreen or expired
          if (proj.x < -50 || proj.x > CANVAS_WIDTH + 50 || proj.duration <= 0) {
            e.projectiles.splice(i, 1);
          }
        }

        // Online throttled state sync (position/pose/meter only — HP synced via hit events)
        const syncInterval = socket.isUsingWebSocket() ? 4 : 8;
        if (isOnline && onlineRoomId && e.frameCount % syncInterval === 0) {
          const myFighter = onlinePlayerIndex === 0 ? p1 : p2;
          socket.send('game_action', {
            roomId: onlineRoomId,
            action: 'fighter_sync',
            data: {
              id: onlinePlayerIndex,
              p: {
                x: Math.round(myFighter.x * 10) / 10,
                y: Math.round(myFighter.y * 10) / 10,
                vx: Math.round(myFighter.vx * 10) / 10,
                vy: Math.round(myFighter.vy * 10) / 10,
                facing: myFighter.facing,
                meter: myFighter.meter,
                isAttacking: myFighter.isAttacking,
                attackType: myFighter.attackType,
                isBlocking: myFighter.isBlocking,
                isCrouching: myFighter.isCrouching,
                isGrounded: myFighter.isGrounded,
              }
            }
          });
        }

        // Sync React HUD state
        setHudState({
          p1Hp: p1.hp,
          p1MaxHp: p1.maxHp,
          p1Meter: p1.meter,
          p2Hp: p2.hp,
          p2MaxHp: p2.maxHp,
          p2Meter: p2.meter,
          p1Combo: p1.comboCount,
          p2Combo: p2.comboCount,
        });
      }

      // 3. Canvas Rendering
      ctx.save();

      // Screen Shake
      if (e.shake > 0) {
        const shakeX = (Math.random() - 0.5) * e.shake;
        const shakeY = (Math.random() - 0.5) * e.shake;
        ctx.translate(shakeX, shakeY);
        e.shake *= 0.85;
        if (e.shake < 0.5) e.shake = 0;
      }

      // Draw Arena Background
      drawArenaBackground(ctx);

      // Draw Particles
      for (let i = e.particles.length - 1; i >= 0; i--) {
        const pt = e.particles[i];
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.alpha -= pt.decay;

        if (pt.alpha <= 0) {
          e.particles.splice(i, 1);
          continue;
        }

        ctx.globalAlpha = pt.alpha;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Draw Projectiles
      e.projectiles.forEach(proj => {
        ctx.save();
        ctx.shadowColor = proj.color;
        ctx.shadowBlur = 20;
        ctx.fillStyle = proj.color;
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, proj.radius, 0, Math.PI * 2);
        ctx.fill();

        // Inner glowing core
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, proj.radius * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // Draw Fighters
      if (p1) drawFighterSprite(ctx, p1, p1Char);
      if (p2) drawFighterSprite(ctx, p2, p2Char);

      ctx.restore();

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [matchState, isOnline, onlineRoomId, gameMode, onlinePlayerIndex, p1Char, p2Char, aiDifficulty, createFighter, handleRoundWin]);

  // Background Arena Painter
  const drawArenaBackground = (ctx: CanvasRenderingContext2D) => {
    // Sky gradient
    const skyGradient = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    skyGradient.addColorStop(0, '#020617');
    skyGradient.addColorStop(0.5, '#0f172a');
    skyGradient.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = skyGradient;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Neon Cyber Skyline (Buildings)
    ctx.fillStyle = '#090d16';
    const buildings = [
      { x: 30, w: 70, h: 220 },
      { x: 120, w: 90, h: 260 },
      { x: 230, w: 80, h: 180 },
      { x: 330, w: 110, h: 280 },
      { x: 460, w: 75, h: 210 },
      { x: 555, w: 95, h: 250 },
      { x: 670, w: 85, h: 230 },
    ];
    buildings.forEach(b => {
      ctx.fillRect(b.x, GROUND_Y - b.h, b.w, b.h);
      // Windows
      ctx.fillStyle = 'rgba(6, 182, 212, 0.2)';
      for (let wy = GROUND_Y - b.h + 20; wy < GROUND_Y - 20; wy += 28) {
        for (let wx = b.x + 10; wx < b.x + b.w - 10; wx += 18) {
          if (Math.sin(wx + wy) > 0.1) {
            ctx.fillRect(wx, wy, 8, 12);
          }
        }
      }
      ctx.fillStyle = '#090d16';
    });

    // Glowing Horizon Line
    ctx.shadowColor = '#06b6d4';
    ctx.shadowBlur = 15;
    ctx.strokeStyle = '#06b6d4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(CANVAS_WIDTH, GROUND_Y);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Ground Platform
    ctx.fillStyle = '#05070e';
    ctx.fillRect(0, GROUND_Y, CANVAS_WIDTH, CANVAS_HEIGHT - GROUND_Y);

    // Perspective Ground Grid
    ctx.strokeStyle = 'rgba(99, 102, 241, 0.25)';
    ctx.lineWidth = 1.5;
    for (let x = 0; x <= CANVAS_WIDTH; x += 50) {
      ctx.beginPath();
      ctx.moveTo(x, GROUND_Y);
      ctx.lineTo(x + (x - CANVAS_WIDTH / 2) * 0.8, CANVAS_HEIGHT);
      ctx.stroke();
    }
    for (let y = GROUND_Y + 15; y < CANVAS_HEIGHT; y += 22) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_WIDTH, y);
      ctx.stroke();
    }
  };

  // Character Sprite Vector Rendering
  const drawFighterSprite = (ctx: CanvasRenderingContext2D, fighter: FighterEntity, char: CharacterInfo) => {
    ctx.save();
    ctx.translate(fighter.x + fighter.width / 2, fighter.y + fighter.height);
    if (fighter.facing === 'left') {
      ctx.scale(-1, 1);
    }

    // Shadow on ground
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 26, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Damage Flash
    const isHit = fighter.hitStun > 0;
    const bodyColor = isHit ? '#ffffff' : char.color;
    const accentColor = isHit ? '#fca5a5' : char.accentColor;

    // Blocking Forcefield
    if (fighter.isBlocking) {
      ctx.save();
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 20;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(15, -45, 45, -Math.PI * 0.35, Math.PI * 0.35);
      ctx.stroke();
      ctx.restore();
    }

    // Super Aura Flame
    if (fighter.meter >= 100) {
      ctx.save();
      ctx.shadowColor = char.accentColor;
      ctx.shadowBlur = 25;
      ctx.strokeStyle = char.accentColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -45, 52 + Math.sin(Date.now() * 0.01) * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Legs
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-14, -40, 10, 40);
    ctx.fillRect(4, -40, 10, 40);
    // Shoes / Cyber Boots
    ctx.fillStyle = bodyColor;
    ctx.fillRect(-16, -10, 13, 10);
    ctx.fillRect(4, -10, 13, 10);

    // Torso / Cyber Armor
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-16, -72, 32, 36);
    // Chest core glow
    ctx.fillStyle = accentColor;
    ctx.shadowColor = accentColor;
    ctx.shadowBlur = 10;
    ctx.fillRect(-8, -65, 16, 18);
    ctx.shadowBlur = 0;

    // Head / Helmet
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.roundRect(-12, -94, 24, 22, [6, 6, 2, 2]);
    ctx.fill();

    // Visor glow
    ctx.fillStyle = '#00ffff';
    ctx.shadowColor = '#00ffff';
    ctx.shadowBlur = 8;
    ctx.fillRect(2, -87, 12, 6);
    ctx.shadowBlur = 0;

    // Arms & Attack Extensions
    if (fighter.isAttacking) {
      ctx.save();
      ctx.fillStyle = bodyColor;
      ctx.shadowColor = accentColor;
      ctx.shadowBlur = 15;

      if (fighter.attackType === 'light') {
        // Extended punch
        ctx.fillRect(6, -65, 42, 12);
        // Punch flash
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.arc(48, -59, 12, 0, Math.PI * 2);
        ctx.fill();
      } else if (fighter.attackType === 'heavy') {
        // Extended high kick / sword slash
        ctx.fillRect(10, -50, 52, 15);
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.arc(62, -42, 18, 0, Math.PI * 2);
        ctx.fill();
      } else if (fighter.attackType === 'super') {
        // Epic charging forward pose
        ctx.fillRect(4, -68, 55, 20);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(58, -58, 25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      // Idle arms
      ctx.fillStyle = bodyColor;
      ctx.fillRect(-18, -68, 8, 26);
      ctx.fillRect(10, -68, 8, 26);
    }

    ctx.restore();
  };

  // Virtual Controls for Mobile/Touch
  const sendVirtualInput = (action: keyof FighterInputState, value: boolean) => {
    const inputs = engineRef.current;
    const target = isOnline && onlinePlayerIndex === 1 ? inputs.p2Inputs : inputs.p1Inputs;
    target[action] = value;
  };

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col items-center">
      
      {/* Top Controls Bar */}
      <div className="w-full flex flex-wrap items-center justify-between gap-3 bg-slate-900/90 border border-pink-500/30 p-3 sm:p-4 rounded-2xl shadow-xl backdrop-blur-md mb-4">
        
        {/* Left: Mode Switcher */}
        <div className="flex items-center gap-3">
          {isOnline ? (
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <div className="flex flex-col">
                <span className="text-xs font-mono uppercase text-pink-400">Cyber Brawl Online</span>
                <span className="font-arcade text-xs text-white">ROOM: {onlineRoomId}</span>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
              <button
                onClick={() => { sound.playButton(); setGameMode('ai'); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                  gameMode === 'ai' ? 'bg-pink-500 text-slate-950 shadow-md' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Bot className="w-3.5 h-3.5" />
                VS AI
              </button>
              <button
                onClick={() => { sound.playButton(); setGameMode('local'); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                  gameMode === 'local' ? 'bg-pink-500 text-slate-950 shadow-md' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                2P Local
              </button>
            </div>
          )}
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2">
          {!isOnline && gameMode === 'ai' && (
            <div className="flex items-center gap-1 bg-slate-950 px-2 py-1 rounded-xl border border-slate-800 text-xs">
              <span className="text-slate-400 mr-1 hidden sm:inline">AI:</span>
              {(['easy', 'medium', 'hard'] as const).map(diff => (
                <button
                  key={diff}
                  onClick={() => { sound.playButton(); setAiDifficulty(diff); }}
                  className={`px-2 py-1 rounded capitalize font-medium transition ${
                    aiDifficulty === diff
                      ? 'bg-pink-500/20 text-pink-300 border border-pink-500/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {diff}
                </button>
              ))}
            </div>
          )}

          <button
            onClick={() => { sound.playButton(); setIsCharSelectOpen(true); }}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Swords className="w-3.5 h-3.5 text-pink-400" />
            Fighters
          </button>

          <button
            onClick={() => handleOnlineOrLocalRestart(true)}
            title="Restart Match"
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          {isOnline && onExitOnline && (
            <button
              onClick={() => { sound.playButton(); onExitOnline(); }}
              className="px-3 py-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 border border-rose-500/40 text-rose-300 text-xs font-semibold transition"
            >
              Exit Arena
            </button>
          )}
        </div>
      </div>

      {/* Main Fighter Stage Container */}
      <div className="relative w-full aspect-[16/9] max-w-[880px] bg-black rounded-3xl overflow-hidden border-2 border-pink-500/40 shadow-2xl shadow-pink-950/50">
        
        {/* Canvas Game Engine */}
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          className="w-full h-full object-contain block select-none"
        />

        {/* HUD Overlay: Health Bars, Timer, Super Gauges */}
        <div className="absolute top-0 inset-x-0 p-3 sm:p-5 pointer-events-none select-none">
          <div className="flex items-start justify-between gap-4">
            
            {/* Player 1 HUD */}
            <div className="flex-1 max-w-[42%]">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-lg">{p1Char.avatar}</span>
                  <span className="font-arcade text-xs sm:text-sm text-cyan-400 font-bold glow-cyan">
                    {p1Char.name}
                  </span>
                </div>
                {/* Rounds won markers */}
                <div className="flex items-center gap-1">
                  {[0, 1].map(r => (
                    <div
                      key={r}
                      className={`w-3 h-3 rounded-full border border-cyan-400 transition-all ${
                        p1RoundsWon > r ? 'bg-cyan-400 shadow-md shadow-cyan-400' : 'bg-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* P1 HP Bar */}
              <div className="w-full h-4 sm:h-5 bg-slate-950 rounded-lg p-0.5 border border-cyan-500/50 shadow-inner overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-500 via-sky-400 to-emerald-400 rounded transition-all duration-150"
                  style={{ width: `${hudState.p1Hp}%` }}
                />
              </div>

              {/* P1 Super Meter */}
              <div className="mt-1.5 flex items-center gap-1.5">
                <span className="text-[10px] font-mono text-cyan-300 font-bold">METER</span>
                <div className="flex-1 h-2 bg-slate-950 rounded border border-cyan-900 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-100 ${
                      hudState.p1Meter >= 100 
                        ? 'bg-gradient-to-r from-amber-400 to-rose-500 animate-pulse' 
                        : 'bg-cyan-500'
                    }`}
                    style={{ width: `${hudState.p1Meter}%` }}
                  />
                </div>
                {hudState.p1Meter >= 100 && (
                  <span className="text-[10px] font-arcade text-amber-400 animate-bounce">
                    MAX!
                  </span>
                )}
              </div>
            </div>

            {/* Center: Round Timer & Announcer */}
            <div className="flex flex-col items-center">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-slate-950/90 border-2 border-pink-500/60 flex items-center justify-center font-arcade text-xl sm:text-2xl text-yellow-400 shadow-xl glow-yellow">
                {roundTimer}
              </div>
              <span className="text-[10px] font-mono font-bold text-slate-400 mt-1 uppercase">
                ROUND {roundNumber}
              </span>
            </div>

            {/* Player 2 HUD */}
            <div className="flex-1 max-w-[42%] flex flex-col items-end">
              <div className="w-full flex items-center justify-between mb-1">
                {/* Rounds won markers */}
                <div className="flex items-center gap-1">
                  {[0, 1].map(r => (
                    <div
                      key={r}
                      className={`w-3 h-3 rounded-full border border-pink-400 transition-all ${
                        p2RoundsWon > r ? 'bg-pink-400 shadow-md shadow-pink-400' : 'bg-transparent'
                      }`}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-arcade text-xs sm:text-sm text-pink-400 font-bold glow-magenta">
                    {p2Char.name}
                  </span>
                  <span className="text-lg">{p2Char.avatar}</span>
                </div>
              </div>

              {/* P2 HP Bar */}
              <div className="w-full h-4 sm:h-5 bg-slate-950 rounded-lg p-0.5 border border-pink-500/50 shadow-inner overflow-hidden">
                <div
                  className="h-full bg-gradient-to-l from-pink-500 via-rose-400 to-amber-400 rounded transition-all duration-150 ml-auto"
                  style={{ width: `${hudState.p2Hp}%` }}
                />
              </div>

              {/* P2 Super Meter */}
              <div className="w-full mt-1.5 flex items-center gap-1.5">
                {hudState.p2Meter >= 100 && (
                  <span className="text-[10px] font-arcade text-amber-400 animate-bounce">
                    MAX!
                  </span>
                )}
                <div className="flex-1 h-2 bg-slate-950 rounded border border-pink-900 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-100 ml-auto ${
                      hudState.p2Meter >= 100 
                        ? 'bg-gradient-to-l from-amber-400 to-rose-500 animate-pulse' 
                        : 'bg-pink-500'
                    }`}
                    style={{ width: `${hudState.p2Meter}%` }}
                  />
                </div>
                <span className="text-[10px] font-mono text-pink-300 font-bold">METER</span>
              </div>
            </div>
          </div>
        </div>

        {/* Center Screen Announcement banner (READY, FIGHT, K.O.) */}
        {announcement && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
            <div className="px-8 py-4 bg-slate-950/85 border-y-2 border-yellow-400/80 shadow-2xl backdrop-blur-sm transform skew-x-[-10deg] animate-in zoom-in-75 duration-150">
              <h2 className="font-arcade text-2xl sm:text-4xl text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 via-amber-400 to-red-500 tracking-widest glow-yellow text-center">
                {announcement}
              </h2>
            </div>
          </div>
        )}

        {/* Match Over Banner */}
        {matchState === 'match_over' && matchWinner !== null && (
          <div className="absolute inset-0 z-40 bg-black/80 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center animate-in fade-in">
            <Trophy className="w-16 h-16 text-yellow-400 mb-3 animate-bounce" />
            <h2 className="font-arcade text-2xl sm:text-3xl text-yellow-400 mb-2 glow-yellow">
              {matchWinner === 0 ? p1Char.name : p2Char.name} WINS!
            </h2>
            <p className="text-slate-300 text-sm max-w-sm mb-6">
              Supreme Champion of the Cyber Brawl Arena!
            </p>
            <div className="flex items-center gap-3">
              <button
                onClick={() => handleOnlineOrLocalRestart(true)}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white font-bold text-sm shadow-xl shadow-pink-500/30 transition active:scale-95"
              >
                Rematch Battle
              </button>
              <button
                onClick={() => setIsCharSelectOpen(true)}
                className="px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm transition"
              >
                Change Fighter
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Keyboard Controls Guide */}
      <div className="w-full mt-4 p-3 bg-slate-900/80 border border-slate-800 rounded-xl text-xs text-slate-400 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="font-bold text-cyan-400">P1 Controls:</span>
          <span>Move: <kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-200">W</kbd><kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-200">A</kbd><kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-200">S</kbd><kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-200">D</kbd></span>
          <span>Punch: <kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-200">F</kbd></span>
          <span>Kick: <kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-200">G</kbd></span>
          <span>Special: <kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-200">H</kbd></span>
          <span>Super: <kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-200">V / Space</kbd></span>
          <span>Block: <kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-200">B / Shift</kbd></span>
        </div>
        {gameMode === 'local' && !isOnline && (
          <div className="flex items-center gap-2 text-pink-400">
            <span className="font-bold">P2:</span>
            <span>Move: <kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-200">Arrows</kbd></span>
            <span>Punch: <kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-200">1/U</kbd></span>
            <span>Kick: <kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-200">2/I</kbd></span>
            <span>Special: <kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-200">3/O</kbd></span>
            <span>Super: <kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-200">4/P</kbd></span>
          </div>
        )}
      </div>

      {/* Virtual On-Screen Controls for Touch / Quick Access */}
      <div className="w-full mt-3 grid grid-cols-2 gap-3 sm:hidden">
        {/* D-Pad */}
        <div className="grid grid-cols-3 gap-1 bg-slate-900/90 p-2 rounded-2xl border border-slate-800">
          <div />
          <button
            onTouchStart={() => sendVirtualInput('up', true)}
            onTouchEnd={() => sendVirtualInput('up', false)}
            onMouseDown={() => sendVirtualInput('up', true)}
            onMouseUp={() => sendVirtualInput('up', false)}
            className="h-10 bg-slate-800 rounded-lg flex items-center justify-center text-white active:bg-cyan-500"
          >
            ▲
          </button>
          <div />
          <button
            onTouchStart={() => sendVirtualInput('left', true)}
            onTouchEnd={() => sendVirtualInput('left', false)}
            onMouseDown={() => sendVirtualInput('left', true)}
            onMouseUp={() => sendVirtualInput('left', false)}
            className="h-10 bg-slate-800 rounded-lg flex items-center justify-center text-white active:bg-cyan-500"
          >
            ◀
          </button>
          <button
            onTouchStart={() => sendVirtualInput('down', true)}
            onTouchEnd={() => sendVirtualInput('down', false)}
            onMouseDown={() => sendVirtualInput('down', true)}
            onMouseUp={() => sendVirtualInput('down', false)}
            className="h-10 bg-slate-800 rounded-lg flex items-center justify-center text-white active:bg-cyan-500"
          >
            ▼
          </button>
          <button
            onTouchStart={() => sendVirtualInput('right', true)}
            onTouchEnd={() => sendVirtualInput('right', false)}
            onMouseDown={() => sendVirtualInput('right', true)}
            onMouseUp={() => sendVirtualInput('right', false)}
            className="h-10 bg-slate-800 rounded-lg flex items-center justify-center text-white active:bg-cyan-500"
          >
            ▶
          </button>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2 bg-slate-900/90 p-2 rounded-2xl border border-slate-800">
          <button
            onTouchStart={() => sendVirtualInput('lightAttack', true)}
            onTouchEnd={() => sendVirtualInput('lightAttack', false)}
            onMouseDown={() => sendVirtualInput('lightAttack', true)}
            onMouseUp={() => sendVirtualInput('lightAttack', false)}
            className="h-10 bg-cyan-700/60 rounded-lg text-xs font-bold text-white active:bg-cyan-500"
          >
            PUNCH (F)
          </button>
          <button
            onTouchStart={() => sendVirtualInput('heavyAttack', true)}
            onTouchEnd={() => sendVirtualInput('heavyAttack', false)}
            onMouseDown={() => sendVirtualInput('heavyAttack', true)}
            onMouseUp={() => sendVirtualInput('heavyAttack', false)}
            className="h-10 bg-pink-700/60 rounded-lg text-xs font-bold text-white active:bg-pink-500"
          >
            KICK (G)
          </button>
          <button
            onTouchStart={() => sendVirtualInput('special', true)}
            onTouchEnd={() => sendVirtualInput('special', false)}
            onMouseDown={() => sendVirtualInput('special', true)}
            onMouseUp={() => sendVirtualInput('special', false)}
            className="h-10 bg-amber-700/60 rounded-lg text-xs font-bold text-white active:bg-amber-500"
          >
            SPECIAL (H)
          </button>
          <button
            onTouchStart={() => sendVirtualInput('superAttack', true)}
            onTouchEnd={() => sendVirtualInput('superAttack', false)}
            onMouseDown={() => sendVirtualInput('superAttack', true)}
            onMouseUp={() => sendVirtualInput('superAttack', false)}
            className="h-10 bg-fuchsia-700/60 rounded-lg text-xs font-bold text-white active:bg-fuchsia-500"
          >
            SUPER (V)
          </button>
        </div>
      </div>

      {/* Online Chat and Taunt bar */}
      {isOnline && (
        <div className="w-full max-w-xl mt-4">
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

      {/* Character Select Modal */}
      {isCharSelectOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-3xl bg-slate-900 border border-pink-500/40 rounded-3xl p-6 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <Swords className="w-6 h-6 text-pink-400" />
                <div>
                  <h3 className="font-arcade text-lg text-white">SELECT YOUR FIGHTER</h3>
                  {isOnline && onlineRoomId && (
                    <div className="flex items-center gap-2 mt-1 text-[11px] font-mono">
                      <span className="text-cyan-400">ROOM: <strong>{onlineRoomId}</strong></span>
                      <button
                        onClick={() => {
                          navigator.clipboard?.writeText(onlineRoomId);
                          setCopiedRoomCode(true);
                          sound.playButton();
                          setTimeout(() => setCopiedRoomCode(false), 2000);
                        }}
                        className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
                      >
                        {copiedRoomCode ? 'Copied!' : 'Copy Code'}
                      </button>
                      <span className="text-slate-400">
                        • {onlinePlayers.length < 2 ? 'Waiting for Player 2...' : opponentReady ? 'Opponent READY!' : 'Opponent Picking...'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
              {isOnline && onExitOnline ? (
                <button
                  onClick={() => { sound.playButton(); onExitOnline(); }}
                  className="px-3 py-1.5 rounded-lg bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/40 text-rose-300 text-xs font-semibold transition"
                >
                  Leave Room
                </button>
              ) : (
                <button
                  onClick={() => setIsCharSelectOpen(false)}
                  className="text-slate-400 hover:text-white font-mono text-lg"
                >
                  ✕
                </button>
              )}
            </div>

            {isOnline && (
              <div className="mt-4 flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-slate-950/80 border border-slate-800 text-xs font-mono">
                <div className="flex items-center gap-2">
                  <span className="text-cyan-400 font-bold">P1:</span>
                  <span>{p1Char.avatar} {p1Char.name}</span>
                  {(onlinePlayerIndex === 0 ? onlineReady : opponentReady) && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px]">READY</span>
                  )}
                </div>
                <span className="text-pink-500 font-arcade text-[10px]">VS</span>
                <div className="flex items-center gap-2">
                  <span className="text-pink-400 font-bold">P2:</span>
                  <span>{onlinePlayers.length < 2 ? 'Waiting...' : `${p2Char.avatar} ${p2Char.name}`}</span>
                  {onlinePlayers.length >= 2 && (onlinePlayerIndex === 1 ? onlineReady : opponentReady) && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px]">READY</span>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 my-6">
              {FIGHTER_CHARACTERS.map((char) => {
                const myPlayerNum: 1 | 2 = isOnline && onlinePlayerIndex === 1 ? 2 : 1;
                const isSelected = myPlayerNum === 1 ? p1Char.id === char.id : p2Char.id === char.id;
                return (
                  <div
                    key={char.id}
                    onClick={() => handleSelectCharacter(char, myPlayerNum)}
                    className={`relative p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-slate-800/90 border-pink-500 shadow-xl shadow-pink-500/20 scale-[1.03]'
                        : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-4xl text-center mb-2 select-none">{char.avatar}</div>
                    <h4 className="font-arcade text-center text-sm font-bold text-white mb-0.5">
                      {char.name}
                    </h4>
                    <p className="text-center text-[10px] text-pink-400 font-mono mb-3 uppercase tracking-wider">
                      {char.title}
                    </p>

                    {/* Stats Bars */}
                    <div className="space-y-1.5 text-[10px] font-mono text-slate-300">
                      <div className="flex justify-between items-center">
                        <span>Speed</span>
                        <div className="w-16 h-1.5 bg-slate-800 rounded">
                          <div className="h-full bg-cyan-400 rounded" style={{ width: `${(char.speed / 6) * 100}%` }} />
                        </div>
                      </div>
                      <div className="flex justify-between items-center">
                        <span>Power</span>
                        <div className="w-16 h-1.5 bg-slate-800 rounded">
                          <div className="h-full bg-rose-400 rounded" style={{ width: `${(char.power / 6) * 100}%` }} />
                        </div>
                      </div>
                      <div className="flex justify-between items-center">
                        <span>Defense</span>
                        <div className="w-16 h-1.5 bg-slate-800 rounded">
                          <div className="h-full bg-purple-400 rounded" style={{ width: `${(char.defense / 6) * 100}%` }} />
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 pt-2 border-t border-slate-800/60 text-[10px] text-slate-400">
                      <div><strong className="text-amber-400">Special:</strong> {char.specialName}</div>
                      <div><strong className="text-pink-400">Super:</strong> {char.superName}</div>
                    </div>

                    {isSelected && (
                      <div className="absolute top-2 right-2 w-5 h-5 rounded-full bg-pink-500 flex items-center justify-center text-white text-xs">
                        <Check className="w-3 h-3" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-slate-400 font-mono">
                {isOnline ? (onlineReady ? 'Waiting for opponent to lock in...' : 'Select fighter and click Confirm!') : 'Prepare for battle!'}
              </span>
              <button
                onClick={handleConfirmReady}
                disabled={isOnline && onlineReady}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider shadow-lg shadow-pink-500/25 transition active:scale-95"
              >
                {isOnline ? (onlineReady ? 'LOCKED IN ✓' : 'CONFIRM FIGHTER') : 'ENTER ARENA'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
