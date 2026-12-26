import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Flame, Sparkles, Heart, Trophy, Volume2, VolumeX, ArrowLeft,
  Users, RefreshCw, Star, Cookie, Smile, Shield, Share2, Play, AlertTriangle, Copy, Check
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { LavaCharacter, LavaPlatform, LavaOnlinePlayer, UserProfile, RoomPlayer } from '../../types';
import { sound } from '../../services/audio';
import { socket } from '../../services/socket';

interface FloorIsLavaGameProps {
  userProfile: UserProfile;
  onExit: () => void;
  onlineRoomId?: string | null;
  onlinePlayerIndex?: number;
  onlinePlayers?: RoomPlayer[];
}

// 6 Adorable Characters Crafted for 5-Year-Olds
const LAVA_CHARACTERS: LavaCharacter[] = [
  { id: 'dino', name: 'Dino Rex', avatar: '🦖', color: '#10b981', quote: 'Rawr! I can jump super high!', voiceCue: 'Rawr! Dino Rex is ready!' },
  { id: 'bear', name: 'Barnaby Bear', avatar: '🐻', color: '#f59e0b', quote: 'I love soft honey cushions!', voiceCue: 'Barnaby Bear wants a cuddle cushion!' },
  { id: 'bunny', name: 'Bun-Bun', avatar: '🐰', color: '#ec4899', quote: 'Boing boing! Look at me hop!', voiceCue: 'Bun-Bun says boing boing!' },
  { id: 'puppy', name: 'Sparky Pup', avatar: '🐶', color: '#3b82f6', quote: 'Woof! Safety on the couch!', voiceCue: 'Sparky Pup is ready to hop!' },
  { id: 'kitty', name: 'Mittens Cat', avatar: '🐱', color: '#f97316', quote: 'Meow! No lava paws for me!', voiceCue: 'Mittens says meow, floor is lava!' },
  { id: 'robot', name: 'Beep-Boop', avatar: '🤖', color: '#06b6d4', quote: 'Beep boop! Safety shield on!', voiceCue: 'Beep boop, safety protocol ready!' },
];

// Lava Wave Heights in Different Rounds
export interface LavaWaveLevel {
  name: string;
  badge: string;
  heightPercent: number; // Height % of the arena that the lava reaches
  description: string;
  voiceText: string;
  colorClass: string;
  safeFloorSummary: string;
}

const LAVA_WAVE_LEVELS: LavaWaveLevel[] = [
  {
    name: 'Low Lava Splash 🌊',
    badge: 'ROUND 1: LOW LAVA (22%)',
    heightPercent: 22,
    description: 'Floor flooded! Low pillows, tables, and couch are safe!',
    voiceText: 'Round 1! Low lava splash! All cushions and couch are safe!',
    colorClass: 'from-amber-600 via-orange-500 to-yellow-300',
    safeFloorSummary: 'All cushions, tables & couch are safe! ⭐',
  },
  {
    name: 'Medium Lava Wave 🌋',
    badge: 'ROUND 2: MEDIUM LAVA (34%)',
    heightPercent: 34,
    description: 'Low pillows covered! Jump up to Table, Beanbag, Couch or High Tower!',
    voiceText: 'Medium lava wave! Low pillows are covered! Jump up high!',
    colorClass: 'from-orange-600 via-red-500 to-yellow-300',
    safeFloorSummary: 'Pillows submerged! Jump to Table, Beanbag or Couch!',
  },
  {
    name: 'High Lava Surge 💥',
    badge: 'ROUND 3: HIGH LAVA (46%)',
    heightPercent: 46,
    description: 'Table & pillows covered! Jump onto the Couch or the High Tower!',
    voiceText: 'High lava surge! The table is submerged! Jump to the couch or tower!',
    colorClass: 'from-red-600 via-rose-500 to-orange-400',
    safeFloorSummary: 'Table covered! Jump to the Big Couch or High Tower!',
  },
  {
    name: 'MEGA VOLCANO TSUNAMI 🔥',
    badge: 'ROUND 4: MEGA LAVA (58%)',
    heightPercent: 58,
    description: 'EXTREME LAVA! Couch & pillows underwater! Only the High Tower is safe!',
    voiceText: 'Mega volcano tsunami! Get onto the High Tower right now!',
    colorClass: 'from-purple-700 via-red-600 to-yellow-300',
    safeFloorSummary: 'Only the High Tower is safe! Get to the peak!',
  },
];

interface EnvironmentTheme {
  id: string;
  name: string;
  bgGradient: string;
  floorColor: string;
  furniture: LavaPlatform[];
}

const THEMES: EnvironmentTheme[] = [
  {
    id: 'living_room',
    name: '🛋️ Cozy Living Room',
    bgGradient: 'from-sky-900 via-indigo-950 to-slate-950',
    floorColor: 'from-amber-900/80 to-amber-950',
    furniture: [
      { id: 'yellow_cushion', name: 'Yellow Pillow', icon: '⭐', xPercent: 12, yPercent: 24, widthPercent: 13, type: 'cushion', hasCookie: true },
      { id: 'blue_cushion', name: 'Cloud Pillow', icon: '☁️', xPercent: 28, yPercent: 26, widthPercent: 13, type: 'cushion' },
      { id: 'coffee_table', name: 'Coffee Table', icon: '🪵', xPercent: 44, yPercent: 38, widthPercent: 16, type: 'table', hasCookie: true },
      { id: 'beanbag', name: 'Rainbow Beanbag', icon: '🟣', xPercent: 62, yPercent: 46, widthPercent: 15, type: 'chair' },
      { id: 'couch', name: 'Big Fluffy Couch', icon: '🛋️', xPercent: 78, yPercent: 50, widthPercent: 18, type: 'couch', hasCookie: true },
      { id: 'bookshelf', name: 'High Book Tower', icon: '📚', xPercent: 92, yPercent: 66, widthPercent: 14, type: 'chair', hasCookie: true },
    ]
  },
  {
    id: 'jungle',
    name: '🌴 Jungle Playpark',
    bgGradient: 'from-emerald-950 via-teal-950 to-slate-950',
    floorColor: 'from-amber-950 to-yellow-950',
    furniture: [
      { id: 'mushroom_1', name: 'Red Mushroom', icon: '🍄', xPercent: 12, yPercent: 24, widthPercent: 13, type: 'cushion', hasCookie: true },
      { id: 'mushroom_2', name: 'Gold Mushroom', icon: '🍄', xPercent: 28, yPercent: 26, widthPercent: 13, type: 'cushion' },
      { id: 'stone_slab', name: 'Mossy Rock', icon: '🪨', xPercent: 44, yPercent: 38, widthPercent: 16, type: 'table', hasCookie: true },
      { id: 'tree_stump', name: 'Giant Stump', icon: '🪵', xPercent: 62, yPercent: 46, widthPercent: 15, type: 'rock' },
      { id: 'palm_leaf', name: 'Jungle Hammock', icon: '🌴', xPercent: 78, yPercent: 50, widthPercent: 18, type: 'chair', hasCookie: true },
      { id: 'treehouse', name: 'High Treehouse', icon: '🏡', xPercent: 92, yPercent: 66, widthPercent: 14, type: 'chair', hasCookie: true },
    ]
  },
  {
    id: 'candy',
    name: '🍭 Candy Volcano',
    bgGradient: 'from-pink-950 via-purple-950 to-slate-950',
    floorColor: 'from-rose-950 to-pink-950',
    furniture: [
      { id: 'marshmallow_1', name: 'Marshmallow', icon: '🍥', xPercent: 12, yPercent: 24, widthPercent: 13, type: 'cushion', hasCookie: true },
      { id: 'cupcake', name: 'Mini Cupcake', icon: '🧁', xPercent: 28, yPercent: 26, widthPercent: 13, type: 'cushion' },
      { id: 'chocolate', name: 'Chocolate Bar', icon: '🍫', xPercent: 44, yPercent: 38, widthPercent: 16, type: 'table', hasCookie: true },
      { id: 'donut', name: 'Glazed Donut', icon: '🍩', xPercent: 62, yPercent: 46, widthPercent: 15, type: 'couch' },
      { id: 'gummy', name: 'Gummy Throne', icon: '🧸', xPercent: 78, yPercent: 50, widthPercent: 18, type: 'chair', hasCookie: true },
      { id: 'lollipop_tower', name: 'Lollipop Peak', icon: '🍭', xPercent: 92, yPercent: 66, widthPercent: 14, type: 'chair', hasCookie: true },
    ]
  }
];

export const FloorIsLavaGame: React.FC<FloorIsLavaGameProps> = ({
  userProfile,
  onExit,
  onlineRoomId,
  onlinePlayerIndex = 0,
  onlinePlayers = [],
}) => {
  // Theme & Character
  const [selectedThemeIndex, setSelectedThemeIndex] = useState(0);
  const currentTheme = THEMES[selectedThemeIndex];
  const [selectedChar, setSelectedChar] = useState<LavaCharacter>(LAVA_CHARACTERS[0]);
  const [isCharPickerOpen, setIsCharPickerOpen] = useState(false);

  // Gameplay State
  const [currentPlatformId, setCurrentPlatformId] = useState<string>('couch');
  const [starsScore, setStarsScore] = useState<number>(0);
  const [cookiesCollected, setCookiesCollected] = useState<number>(0);
  const [roundNumber, setRoundNumber] = useState<number>(1);
  const [streakCount, setStreakCount] = useState<number>(0);

  // Current Round's Lava Wave Level & Height
  const currentWaveIndex = (roundNumber - 1) % LAVA_WAVE_LEVELS.length;
  const currentWaveLevel = LAVA_WAVE_LEVELS[currentWaveIndex];

  // Lava Phase
  // 'calm': Safe to explore and hop around
  // 'countdown': 5-second countdown with voice cue
  // 'lava_active': Molten lava reaches round's specific height!
  // 'safe_celebration': Points awarded!
  const [lavaPhase, setLavaPhase] = useState<'calm' | 'countdown' | 'lava_active' | 'safe_celebration'>('calm');
  const [countdownSeconds, setCountdownSeconds] = useState<number>(5);
  const [calmTimerSeconds, setCalmTimerSeconds] = useState<number>(7);
  const [isLavaSplashed, setIsLavaSplashed] = useState(false);
  const [activeEmote, setActiveEmote] = useState<string | null>(null);

  // Friendly AI bots jumping in Solo mode
  const [aiBuddies, setAiBuddies] = useState<{ id: string; name: string; avatar: string; color: string; platformId: string; isSafe: boolean }[]>([
    { id: 'bot_bunny', name: 'Bun-Bun (Friend)', avatar: '🐰', color: '#ec4899', platformId: 'yellow_cushion', isSafe: true },
    { id: 'bot_bear', name: 'Barnaby (Friend)', avatar: '🐻', color: '#f59e0b', platformId: 'couch', isSafe: true },
  ]);

  // Online Players in room
  const [remotePlayers, setRemotePlayers] = useState<Record<string, LavaOnlinePlayer>>({});
  const [copiedCode, setCopiedCode] = useState(false);

  const isHost = !onlineRoomId || onlinePlayerIndex === 0;
  const myPlayerId = onlinePlayers.find(p => p.playerIndex === onlinePlayerIndex)?.id || null;

  const currentPlatformIdRef = useRef(currentPlatformId);
  const currentThemeRef = useRef(currentTheme);
  const currentWaveLevelRef = useRef(currentWaveLevel);
  const selectedCharRef = useRef(selectedChar);
  const userNameRef = useRef(userProfile.name);
  const roundNumberRef = useRef(roundNumber);
  const selectedThemeIndexRef = useRef(selectedThemeIndex);
  currentPlatformIdRef.current = currentPlatformId;
  currentThemeRef.current = currentTheme;
  currentWaveLevelRef.current = currentWaveLevel;
  selectedCharRef.current = selectedChar;
  userNameRef.current = userProfile.name;
  roundNumberRef.current = roundNumber;
  selectedThemeIndexRef.current = selectedThemeIndex;

  // Audio Voice Helper
  const announceVoice = useCallback((msg: string) => {
    sound.speakKidVoice(msg);
  }, []);

  // Helper to evaluate local safety when lava rises
  const evaluateLocalLavaSafety = useCallback((waveLevel: LavaWaveLevel) => {
    const platId = currentPlatformIdRef.current;
    const theme = currentThemeRef.current;
    const currentPlat = theme.furniture.find(p => p.id === platId);
    const isPlayerSubmerged = platId === 'floor' || !currentPlat || (currentPlat.yPercent < waveLevel.heightPercent);

    if (isPlayerSubmerged) {
      sound.playSplash();
      setIsLavaSplashed(true);
      announceVoice(`Oopsie! The lava reached that height! Bouncing you to the highest spot!`);
      setTimeout(() => {
        const highestPlatform = currentThemeRef.current.furniture[currentThemeRef.current.furniture.length - 1];
        setCurrentPlatformId(highestPlatform.id);
        setIsLavaSplashed(false);
        if (onlineRoomId) {
          socket.send('game_action', {
            roomId: onlineRoomId,
            action: 'lava_jump',
            data: {
              platformId: highestPlatform.id,
              characterId: selectedCharRef.current.id,
              avatar: selectedCharRef.current.avatar,
              color: selectedCharRef.current.color,
              name: userNameRef.current,
            }
          });
        }
      }, 1800);
    } else {
      sound.playCheer();
      sound.playWin();
      announceVoice('Yay! You chose high ground above the lava! Super jump!');
      confetti({
        particleCount: 90,
        spread: 85,
        origin: { y: 0.5 },
        colors: ['#38bdf8', '#f43f5e', '#fbbf24', '#34d399', '#a855f7'],
      });
      setStarsScore(s => s + 25);
      setStreakCount(c => c + 1);
    }
  }, [announceVoice, onlineRoomId]);

  const broadcastPhaseUpdate = useCallback((patch: {
    lavaPhase: 'calm' | 'countdown' | 'lava_active' | 'safe_celebration';
    roundNumber: number;
    countdownSeconds: number;
    calmTimerSeconds: number;
    themeIndex: number;
  }) => {
    if (!onlineRoomId || onlinePlayerIndex !== 0) return;
    socket.send('game_action', {
      roomId: onlineRoomId,
      action: 'lava_phase_update',
      data: patch,
    });
  }, [onlineRoomId, onlinePlayerIndex]);

  // Jump onto a platform
  const handleJumpToPlatform = useCallback((platformId: string) => {
    sound.playBoing();
    setCurrentPlatformId(platformId);

    // If platform has cookie/star
    const platform = currentTheme.furniture.find(p => p.id === platformId);
    if (platform?.hasCookie) {
      sound.playMove();
      setCookiesCollected(c => c + 1);
      setStarsScore(s => s + 5);
    }

    // Broadcast if in online room
    if (onlineRoomId) {
      socket.send('game_action', {
        roomId: onlineRoomId,
        action: 'lava_jump',
        data: {
          platformId,
          characterId: selectedChar.id,
          avatar: selectedChar.avatar,
          color: selectedChar.color,
          name: userProfile.name,
        }
      });
    }
  }, [currentTheme.furniture, onlineRoomId, selectedChar, userProfile.name]);

  // Jump onto the floor
  const handleJumpToFloor = () => {
    sound.playBoing();
    setCurrentPlatformId('floor');

    if (onlineRoomId) {
      socket.send('game_action', {
        roomId: onlineRoomId,
        action: 'lava_jump',
        data: {
          platformId: 'floor',
          characterId: selectedChar.id,
          avatar: selectedChar.avatar,
          color: selectedChar.color,
          name: userProfile.name,
        }
      });
    }
  };

  // Silly Emote
  const triggerEmote = (emoji: string) => {
    sound.playButton();
    setActiveEmote(emoji);
    setTimeout(() => setActiveEmote(null), 2500);

    if (onlineRoomId) {
      socket.send('game_action', {
        roomId: onlineRoomId,
        action: 'lava_emote',
        data: {
          emote: emoji,
          name: userProfile.name,
        }
      });
    }
  };

  // Main Floor Is Lava Loop (runs locally offline, or on Host in online rooms)
  useEffect(() => {
    if (!isHost) return;
    let timer: ReturnType<typeof setTimeout>;

    if (lavaPhase === 'calm') {
      if (calmTimerSeconds > 0) {
        timer = setTimeout(() => {
          const nextSec = calmTimerSeconds - 1;
          setCalmTimerSeconds(nextSec);
          broadcastPhaseUpdate({
            lavaPhase: 'calm',
            roundNumber,
            countdownSeconds,
            calmTimerSeconds: nextSec,
            themeIndex: selectedThemeIndex,
          });
        }, 1000);
      } else {
        // Switch to countdown!
        setLavaPhase('countdown');
        setCountdownSeconds(5);
        broadcastPhaseUpdate({
          lavaPhase: 'countdown',
          roundNumber,
          countdownSeconds: 5,
          calmTimerSeconds: 0,
          themeIndex: selectedThemeIndex,
        });
        announceVoice(`Watch out! ${currentWaveLevel.voiceText} in 5, 4, 3, 2, 1!`);
        sound.playSpecial();

        // Move AI bots to safe platforms for this round's height
        setAiBuddies(prev => prev.map(bot => {
          const safePlatforms = currentTheme.furniture.filter(f => f.yPercent >= currentWaveLevel.heightPercent);
          const chosen = safePlatforms.length > 0
            ? safePlatforms[Math.floor(Math.random() * safePlatforms.length)]
            : currentTheme.furniture[currentTheme.furniture.length - 1];
          return { ...bot, platformId: chosen.id, isSafe: true };
        }));
      }
    } else if (lavaPhase === 'countdown') {
      if (countdownSeconds > 0) {
        timer = setTimeout(() => {
          const nextSec = countdownSeconds - 1;
          setCountdownSeconds(nextSec);
          broadcastPhaseUpdate({
            lavaPhase: 'countdown',
            roundNumber,
            countdownSeconds: nextSec,
            calmTimerSeconds: 0,
            themeIndex: selectedThemeIndex,
          });
          sound.playSpinTick();
          if (countdownSeconds === 1) {
            announceVoice(`Lava is rising to ${currentWaveLevel.heightPercent}% height! Jump!`);
          }
        }, 1000);
      } else {
        // Lava rises to the round's specific height!
        setLavaPhase('lava_active');
        broadcastPhaseUpdate({
          lavaPhase: 'lava_active',
          roundNumber,
          countdownSeconds: 0,
          calmTimerSeconds: 0,
          themeIndex: selectedThemeIndex,
        });
        sound.playSplash();

        timer = setTimeout(() => {
          evaluateLocalLavaSafety(currentWaveLevelRef.current);
          setLavaPhase('safe_celebration');
          broadcastPhaseUpdate({
            lavaPhase: 'safe_celebration',
            roundNumber,
            countdownSeconds: 0,
            calmTimerSeconds: 0,
            themeIndex: selectedThemeIndex,
          });
        }, 3200);
      }
    } else if (lavaPhase === 'safe_celebration') {
      timer = setTimeout(() => {
        const nextRound = roundNumber + 1;
        setRoundNumber(nextRound);
        setLavaPhase('calm');
        setCalmTimerSeconds(7);
        broadcastPhaseUpdate({
          lavaPhase: 'calm',
          roundNumber: nextRound,
          countdownSeconds: 5,
          calmTimerSeconds: 7,
          themeIndex: selectedThemeIndex,
        });
      }, 4200);
    }

    return () => clearTimeout(timer);
  }, [isHost, lavaPhase, calmTimerSeconds, countdownSeconds, roundNumber, selectedThemeIndex, announceVoice, currentTheme.furniture, currentWaveLevel, broadcastPhaseUpdate, evaluateLocalLavaSafety]);

  // Online WebSocket Listeners & Initial State Request
  useEffect(() => {
    if (!onlineRoomId) return;

    socket.send('request_room_state', { roomId: onlineRoomId });
    socket.send('game_action', {
      roomId: onlineRoomId,
      action: 'lava_jump',
      data: {
        platformId: currentPlatformIdRef.current,
        characterId: selectedCharRef.current.id,
        avatar: selectedCharRef.current.avatar,
        color: selectedCharRef.current.color,
        name: userNameRef.current,
      }
    });

    const applyRoomState = (state: any) => {
      if (!state) return;
      if (state.playerStates) {
        const filtered: Record<string, LavaOnlinePlayer> = {};
        Object.entries(state.playerStates).forEach(([id, val]: [string, any]) => {
          if (myPlayerId && id === myPlayerId) return;
          if (val) filtered[id] = val as LavaOnlinePlayer;
        });
        setRemotePlayers(prev => ({ ...prev, ...filtered }));
      }
      if (!isHost) {
        if (typeof state.themeIndex === 'number') setSelectedThemeIndex(state.themeIndex);
        if (typeof state.roundNumber === 'number') setRoundNumber(state.roundNumber);
        if (typeof state.countdownSeconds === 'number') setCountdownSeconds(state.countdownSeconds);
        if (typeof state.calmTimerSeconds === 'number') setCalmTimerSeconds(state.calmTimerSeconds);
        if (state.lavaPhase) setLavaPhase(state.lavaPhase);
      }
    };

    const unbindRoomState = socket.on('lava_room_state', (payload: any) => {
      applyRoomState(payload?.state);
    });

    const unbindAction = socket.on('lava_room_action', (payload: any) => {
      const { senderId, action, data } = payload || {};
      if (action === 'lava_jump' && senderId) {
        setRemotePlayers(prev => ({
          ...prev,
          [senderId]: {
            id: senderId,
            name: data.name || 'Friend',
            avatar: data.avatar || '🐰',
            color: data.color || '#38bdf8',
            platformId: data.platformId,
            isSafe: data.platformId !== 'floor',
            score: 0,
          }
        }));
      } else if (action === 'lava_emote' && senderId) {
        setRemotePlayers(prev => {
          if (!prev[senderId]) return prev;
          return {
            ...prev,
            [senderId]: {
              ...prev[senderId],
              emote: data.emote,
            }
          };
        });
        setTimeout(() => {
          setRemotePlayers(prev => {
            if (!prev[senderId]) return prev;
            return {
              ...prev,
              [senderId]: {
                ...prev[senderId],
                emote: undefined,
              }
            };
          });
        }, 2500);
      } else if (action === 'lava_theme_change') {
        if (typeof data?.themeIndex === 'number') {
          setSelectedThemeIndex(data.themeIndex);
        }
      } else if (action === 'lava_phase_update' && !isHost) {
        if (typeof data?.themeIndex === 'number') setSelectedThemeIndex(data.themeIndex);
        if (typeof data?.roundNumber === 'number') setRoundNumber(data.roundNumber);
        if (typeof data?.countdownSeconds === 'number') setCountdownSeconds(data.countdownSeconds);
        if (typeof data?.calmTimerSeconds === 'number') setCalmTimerSeconds(data.calmTimerSeconds);
        if (data?.lavaPhase) {
          setLavaPhase(prev => {
            if (prev !== data.lavaPhase) {
              if (data.lavaPhase === 'countdown') {
                sound.playSpecial();
                const wave = LAVA_WAVE_LEVELS[((data.roundNumber || roundNumberRef.current) - 1) % LAVA_WAVE_LEVELS.length];
                announceVoice(`Watch out! ${wave.voiceText} in 5, 4, 3, 2, 1!`);
              } else if (data.lavaPhase === 'lava_active') {
                sound.playSplash();
              } else if (data.lavaPhase === 'safe_celebration') {
                const wave = LAVA_WAVE_LEVELS[((data.roundNumber || roundNumberRef.current) - 1) % LAVA_WAVE_LEVELS.length];
                evaluateLocalLavaSafety(wave);
              }
            }
            return data.lavaPhase;
          });
        }
      }
    });

    const unbindPlayerLeft = socket.on('player_left', (payload: any) => {
      if (!payload?.playerId) return;
      setRemotePlayers(prev => {
        const copy = { ...prev };
        delete copy[payload.playerId];
        return copy;
      });
    });

    return () => {
      unbindRoomState();
      unbindAction();
      unbindPlayerLeft();
    };
  }, [onlineRoomId, isHost, myPlayerId, announceVoice, evaluateLocalLavaSafety]);

  return (
    <div className="w-full max-w-5xl mx-auto space-y-4 animate-in fade-in pb-12 select-none font-sans">
      
      {/* Kid-Friendly Header Bar */}
      <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-orange-950/80 via-amber-900/60 to-rose-950/80 border-2 border-amber-400/50 shadow-2xl flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => { sound.playButton(); onExit(); }}
            className="w-11 h-11 rounded-2xl bg-slate-900/90 border border-amber-400/50 flex items-center justify-center text-amber-300 hover:text-white hover:bg-slate-800 transition active:scale-95"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-2xl animate-bounce">🌋</span>
              <h1 className="font-arcade text-base sm:text-xl text-amber-300 drop-shadow-[0_2px_10px_rgba(245,158,11,0.5)]">
                THE FLOOR IS LAVA!
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-200 text-[11px] font-bold border border-amber-400/40">
                Ages 5+ • No Sign In
              </span>
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xs text-amber-100 font-bold bg-amber-500/20 px-2 py-0.5 rounded border border-amber-400/40">
                {currentWaveLevel.badge}
              </span>
              <span className="text-xs text-slate-300 hidden sm:inline">
                {currentWaveLevel.description}
              </span>
            </div>
          </div>
        </div>

        {/* Stars, Cookies & Round Pill */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-amber-950/80 border border-amber-400/60 shadow-inner">
            <Star className="w-5 h-5 text-amber-300 fill-amber-300 animate-pulse" />
            <span className="font-arcade text-sm text-amber-300">{starsScore}</span>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-amber-950/80 border border-amber-400/60 shadow-inner">
            <Cookie className="w-5 h-5 text-yellow-400" />
            <span className="font-arcade text-sm text-yellow-300">{cookiesCollected}</span>
          </div>
          <div className="px-3 py-1.5 rounded-2xl bg-rose-950/90 border border-rose-500/50 text-rose-200 font-mono text-xs font-bold">
            Round {roundNumber}
          </div>
        </div>
      </div>

      {/* Main Play Arena Card */}
      <div className={`relative w-full rounded-3xl overflow-hidden border-4 border-amber-400/60 shadow-2xl h-[440px] sm:h-[520px] bg-gradient-to-b ${currentTheme.bgGradient}`}>
        
        {/* Playful Floating Room Ceiling Decor */}
        <div className="absolute top-3 left-4 right-4 flex items-center justify-between pointer-events-none z-10 text-xs text-white/80">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsCharPickerOpen(true)}
              className="pointer-events-auto px-3 py-1.5 rounded-2xl bg-slate-900/80 border border-amber-400/60 text-white font-bold flex items-center gap-2 shadow-lg hover:scale-105 active:scale-95 transition"
            >
              <span className="text-xl">{selectedChar.avatar}</span>
              <span className="text-xs">{selectedChar.name} (Change)</span>
            </button>
            <button
              onClick={() => {
                const nextIdx = (selectedThemeIndex + 1) % THEMES.length;
                setSelectedThemeIndex(nextIdx);
                if (onlineRoomId) {
                  socket.send('game_action', {
                    roomId: onlineRoomId,
                    action: 'lava_theme_change',
                    data: { themeIndex: nextIdx },
                  });
                }
              }}
              className="pointer-events-auto px-3 py-1.5 rounded-2xl bg-slate-900/80 border border-amber-400/60 text-amber-300 font-bold text-xs flex items-center gap-1.5 shadow-lg hover:scale-105 active:scale-95 transition"
            >
              {currentTheme.name} 🔄
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* Lava Height Level Indicator Badge */}
            <div className="px-3 py-1.5 rounded-2xl bg-red-950/90 border-2 border-red-500/80 text-yellow-300 font-mono font-bold text-xs flex items-center gap-1.5 shadow-lg">
              <Flame className="w-4 h-4 text-orange-400 animate-bounce" />
              <span>Wave Height: {currentWaveLevel.heightPercent}%</span>
            </div>

            {onlineRoomId ? (
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(onlineRoomId);
                  setCopiedCode(true);
                  sound.playButton();
                  setTimeout(() => setCopiedCode(false), 2000);
                }}
                className="pointer-events-auto px-3 py-1.5 rounded-2xl bg-emerald-950/90 hover:bg-emerald-900/90 border border-emerald-400/60 text-emerald-300 font-mono font-bold flex items-center gap-1.5 transition"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'Copied!' : `Room: ${onlineRoomId} (${Math.max(1, onlinePlayers.length)})`}</span>
              </button>
            ) : (
              <div className="px-3 py-1.5 rounded-2xl bg-purple-950/80 border border-purple-400/50 text-purple-200 text-xs font-bold hidden sm:flex">
                Playing with Friends!
              </div>
            )}
          </div>
        </div>

        {/* Height Danger Ruler on Left Side for Kids */}
        <div className="absolute left-2.5 top-16 bottom-20 z-10 pointer-events-none flex flex-col justify-between py-1 opacity-80 text-[9px] font-mono font-bold text-yellow-300">
          <div className="flex items-center gap-1">
            <span className="px-1.5 py-0.5 rounded bg-black/70 border border-red-400">60% MEGA</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="px-1.5 py-0.5 rounded bg-black/70 border border-orange-400">46% HIGH</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="px-1.5 py-0.5 rounded bg-black/70 border border-amber-400">34% MED</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="px-1.5 py-0.5 rounded bg-black/70 border border-yellow-400">22% LOW</span>
          </div>
        </div>

        {/* Big Giant Lava Warning Announcement Banner */}
        {lavaPhase === 'countdown' && (
          <div className="absolute inset-x-0 top-16 z-30 flex justify-center pointer-events-none animate-in zoom-in duration-150 px-4">
            <div className="px-6 py-3 rounded-3xl bg-rose-600/95 border-2 border-yellow-300 text-white text-center shadow-2xl shadow-rose-600/50 max-w-lg">
              <div className="font-arcade text-base sm:text-2xl text-yellow-200 animate-pulse tracking-wide">
                🔥 {currentWaveLevel.name.toUpperCase()} IN {countdownSeconds}! 🔥
              </div>
              <p className="text-xs sm:text-sm font-bold text-white mt-1">
                Lava reaches {currentWaveLevel.heightPercent}% height! {currentWaveLevel.safeFloorSummary}
              </p>
            </div>
          </div>
        )}

        {lavaPhase === 'safe_celebration' && (
          <div className="absolute inset-x-0 top-16 z-30 flex justify-center pointer-events-none animate-in zoom-in duration-200 px-4">
            <div className="px-8 py-3 rounded-3xl bg-emerald-600/95 border-2 border-emerald-200 text-white text-center shadow-2xl shadow-emerald-500/50">
              <div className="font-arcade text-xl sm:text-3xl text-yellow-200 animate-bounce tracking-wide">
                ⭐ HIGH GROUND SAFETY! ⭐
              </div>
              <p className="text-xs sm:text-sm font-bold text-emerald-100">
                You stayed above the {currentWaveLevel.heightPercent}% lava wave! +25 Stars!
              </p>
            </div>
          </div>
        )}

        {/* Friendly Splash Notice if Submerged */}
        {isLavaSplashed && (
          <div className="absolute inset-x-0 top-20 z-40 flex justify-center pointer-events-none animate-in zoom-in duration-150 px-4">
            <div className="px-6 py-2.5 rounded-2xl bg-amber-500 text-slate-950 font-bold text-sm shadow-xl flex items-center gap-2 max-w-md">
              <span className="text-2xl">🫧</span>
              <span>Lava reached that height! Bouncing you to the highest spot!</span>
            </div>
          </div>
        )}

        {/* Furniture & Safe Cushions Stage */}
        <div className="absolute inset-0">
          {currentTheme.furniture.map(plat => {
            const isPlayerHere = currentPlatformId === plat.id;
            const botsHere = aiBuddies.filter(b => b.platformId === plat.id);
            const remoteHere = Object.values(remotePlayers).filter(r => r.platformId === plat.id);
            
            // Check if platform is submerged by this round's lava height!
            const isSubmerged = plat.yPercent < currentWaveLevel.heightPercent;

            return (
              <div
                key={plat.id}
                onClick={() => handleJumpToPlatform(plat.id)}
                style={{
                  left: `${plat.xPercent}%`,
                  bottom: `${plat.yPercent}%`,
                  width: `${plat.widthPercent}%`,
                  transform: 'translateX(-50%)',
                }}
                className={`group absolute cursor-pointer rounded-3xl p-2.5 sm:p-3 text-center transition-all duration-300 shadow-xl select-none flex flex-col items-center justify-center ${
                  lavaPhase === 'lava_active' && isSubmerged
                    ? 'bg-red-950/90 border-4 border-red-500 animate-pulse ring-4 ring-orange-500/60 shadow-red-600/60'
                    : isPlayerHere 
                    ? 'bg-gradient-to-t from-amber-400 to-yellow-300 ring-4 ring-amber-200 scale-105 shadow-amber-400/50' 
                    : 'bg-slate-900/80 hover:bg-slate-800/90 border-2 border-white/30 hover:border-amber-300 hover:scale-102'
                }`}
              >
                {/* Safe or Submerged Badge */}
                {lavaPhase === 'lava_active' && (
                  isSubmerged ? (
                    <span className="absolute -top-3 px-2 py-0.5 rounded-full bg-red-600 text-yellow-200 font-bold text-[9px] animate-bounce shadow">
                      ⚠️ UNDER LAVA ({plat.yPercent}%)
                    </span>
                  ) : (
                    <span className="absolute -top-3 px-2 py-0.5 rounded-full bg-emerald-500 text-white font-bold text-[10px] animate-bounce shadow">
                      SAFE! ({plat.yPercent}%)
                    </span>
                  )
                )}

                {/* Platform Height Label */}
                <span className="absolute top-1 left-2 text-[9px] font-mono text-white/50">
                  {plat.yPercent}%
                </span>

                {/* Optional Cookie treat floating on cushion */}
                {plat.hasCookie && (
                  <span className="absolute -top-2 -right-2 text-xl animate-spin origin-center duration-1000">
                    🍪
                  </span>
                )}

                {/* Big Furniture Icon */}
                <span className="text-3xl sm:text-4xl drop-shadow-md group-hover:scale-110 transition-transform">
                  {plat.icon}
                </span>
                
                <span className={`text-[10px] sm:text-xs font-bold mt-1 line-clamp-1 ${
                  isPlayerHere ? 'text-slate-950 font-arcade' : 'text-white'
                }`}>
                  {plat.name}
                </span>

                {/* Characters Standing on this Furniture */}
                <div className="flex items-center justify-center gap-1.5 mt-1.5 flex-wrap min-h-[36px]">
                  {/* Current User Character */}
                  {isPlayerHere && (
                    <div className="relative animate-bounce">
                      <div 
                        className="w-10 h-10 rounded-2xl flex items-center justify-center text-2xl shadow-lg ring-2 ring-white"
                        style={{ backgroundColor: selectedChar.color }}
                      >
                        {selectedChar.avatar}
                      </div>
                      <span className="absolute -bottom-3 inset-x-0 text-[8px] bg-black/80 text-amber-300 font-bold rounded px-1 truncate">
                        YOU
                      </span>
                      {activeEmote && (
                        <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-2xl animate-in zoom-in">
                          {activeEmote}
                        </span>
                      )}
                    </div>
                  )}

                  {/* AI Buddies */}
                  {botsHere.map(bot => (
                    <div key={bot.id} className="relative animate-pulse">
                      <div 
                        className="w-8 h-8 rounded-xl flex items-center justify-center text-lg shadow ring-1 ring-white/60"
                        style={{ backgroundColor: bot.color }}
                      >
                        {bot.avatar}
                      </div>
                    </div>
                  ))}

                  {/* Remote Room Players */}
                  {remoteHere.map(rem => (
                    <div key={rem.id} className="relative animate-bounce">
                      <div 
                        className="w-8 h-8 rounded-xl flex items-center justify-center text-lg shadow ring-1 ring-cyan-300"
                        style={{ backgroundColor: rem.color }}
                      >
                        {rem.avatar}
                      </div>
                      <span className="absolute -bottom-3 inset-x-0 text-[7px] bg-cyan-950 text-cyan-200 font-bold rounded px-0.5 truncate">
                        {rem.name}
                      </span>
                      {rem.emote && (
                        <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-xl animate-in zoom-in">
                          {rem.emote}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Dynamic Molten Lava Rising Layer with Round-Specific Height */}
        <div 
          onClick={handleJumpToFloor}
          style={{
            height: lavaPhase === 'lava_active' 
              ? `${currentWaveLevel.heightPercent}%` 
              : lavaPhase === 'countdown'
              ? '16%'
              : '12%',
          }}
          className={`absolute bottom-0 inset-x-0 cursor-pointer transition-all duration-1000 ease-out flex flex-col justify-end items-center pb-2 select-none z-20 ${
            lavaPhase === 'lava_active' 
              ? `bg-gradient-to-t ${currentWaveLevel.colorClass} animate-pulse shadow-2xl shadow-red-600/80 ring-4 ring-yellow-300` 
              : lavaPhase === 'countdown'
              ? 'bg-gradient-to-t from-orange-950 via-red-950 to-transparent'
              : 'bg-gradient-to-t ' + currentTheme.floorColor
          }`}
        >
          {/* Bubbling Lava Graphics */}
          {lavaPhase === 'lava_active' ? (
            <div className="text-center space-y-1 mb-1">
              <div className="flex items-center justify-center gap-3 text-2xl animate-bounce">
                <span>🔥</span>
                <span>🌋</span>
                <span>🔥</span>
                <span>🌋</span>
                <span>🔥</span>
              </div>
              <span className="font-arcade text-xs sm:text-sm text-slate-950 font-bold bg-yellow-300/95 px-4 py-1 rounded-full shadow-lg">
                ⚠️ {currentWaveLevel.name.toUpperCase()} ({currentWaveLevel.heightPercent}% HEIGHT) ⚠️
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-white/60 font-mono">
              <span>Floor Ground (Tap here to step down)</span>
              {currentPlatformId === 'floor' && (
                <span className="px-2 py-0.5 rounded bg-rose-500 text-white font-bold text-[10px] animate-bounce">
                  YOU ARE ON THE FLOOR!
                </span>
              )}
            </div>
          )}
        </div>

        {/* If Player is on the Floor */}
        {currentPlatformId === 'floor' && (
          <div 
            className="absolute bottom-16 left-1/2 -translate-x-1/2 z-30 animate-bounce flex flex-col items-center"
          >
            <div 
              className="w-12 h-12 rounded-2xl flex items-center justify-center text-3xl shadow-xl ring-4 ring-red-400"
              style={{ backgroundColor: selectedChar.color }}
            >
              {selectedChar.avatar}
            </div>
            <span className="mt-1 px-2 py-0.5 rounded bg-black/90 text-yellow-300 text-[10px] font-bold">
              Jump to Cushion!
            </span>
          </div>
        )}

      </div>

      {/* Big Friendly Jump Buttons for 5-Year-Olds */}
      <div className="p-4 sm:p-5 rounded-3xl bg-slate-900/90 border border-amber-400/40 shadow-xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-arcade text-amber-300">
              TAP A BUTTON TO JUMP:
            </span>
            <span className="text-[11px] font-mono text-slate-400">
              (Choose higher furniture for bigger waves!)
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 font-medium">Silly Emotes:</span>
            {['❤️', '⭐', '🍪', '🦖', '🥳'].map(emoji => (
              <button
                key={emoji}
                onClick={() => triggerEmote(emoji)}
                className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-lg flex items-center justify-center transition active:scale-125"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>

        {/* Giant Easy-Tap Platform Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
          {currentTheme.furniture.map(plat => {
            const isSubmergedInActiveLava = lavaPhase === 'lava_active' && plat.yPercent < currentWaveLevel.heightPercent;

            return (
              <button
                key={plat.id}
                onClick={() => handleJumpToPlatform(plat.id)}
                className={`p-2.5 rounded-2xl font-bold text-xs flex flex-col items-center justify-center gap-1 transition-all active:scale-95 shadow-md ${
                  currentPlatformId === plat.id 
                    ? 'bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 ring-2 ring-white scale-102 font-arcade' 
                    : isSubmergedInActiveLava
                    ? 'bg-red-950/80 text-rose-300 border border-red-500/80 animate-pulse'
                    : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                }`}
              >
                <span className="text-2xl">{plat.icon}</span>
                <span className="truncate w-full text-center">{plat.name}</span>
                <span className="text-[9px] font-mono opacity-80">
                  {plat.yPercent}% High
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Character Select Modal for Kids */}
      {isCharPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-xl bg-slate-900 border-2 border-amber-400 rounded-3xl p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="text-3xl">🧸</span>
                <div>
                  <h3 className="font-arcade text-base sm:text-lg text-amber-300">CHOOSE YOUR BUDDY</h3>
                  <p className="text-xs text-slate-400">Pick your favorite cute animal or robot to jump with!</p>
                </div>
              </div>
              <button
                onClick={() => setIsCharPickerOpen(false)}
                className="text-slate-400 hover:text-white text-xl font-bold font-mono"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {LAVA_CHARACTERS.map(char => (
                <div
                  key={char.id}
                  onClick={() => {
                    sound.playButton();
                    setSelectedChar(char);
                    announceVoice(char.voiceCue);
                    setIsCharPickerOpen(false);
                    if (onlineRoomId) {
                      socket.send('game_action', {
                        roomId: onlineRoomId,
                        action: 'lava_jump',
                        data: {
                          platformId: currentPlatformId,
                          characterId: char.id,
                          avatar: char.avatar,
                          color: char.color,
                          name: userProfile.name,
                        }
                      });
                    }
                  }}
                  className={`p-4 rounded-2xl border-2 cursor-pointer transition-all text-center space-y-2 ${
                    selectedChar.id === char.id 
                      ? 'bg-amber-950/80 border-amber-400 ring-2 ring-amber-300 scale-105 shadow-lg shadow-amber-500/20' 
                      : 'bg-slate-800/80 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  <div className="text-4xl">{char.avatar}</div>
                  <div className="font-arcade text-xs text-white">{char.name}</div>
                  <p className="text-[10px] text-amber-200/90 italic">"{char.quote}"</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
