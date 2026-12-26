import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Gamepad2, Swords, Grid3X3, Users, Zap, Bot, Trophy, 
  ArrowRight, Sparkles, Plus, Globe, Flame, Shield, Play,
  BookOpen, CheckCircle2, Cpu, Wifi, Smartphone, Info,
  Lock, Unlock, GraduationCap, Box, Wand2, RefreshCw, ExternalLink
} from 'lucide-react';
import { GameType, UserProfile } from '../types';
import { sound } from '../services/audio';
import { PWAInstallButton } from './PWAInstallButton';
import { subscribeGlobalOpenRooms, GlobalRoomDoc } from '../lib/firebase';
import {
  GAME_SERVER_REGIONS,
  PreferredRegionId,
  ServerRegionId,
  resolveConcreteRegion,
  getRegionMeta,
} from '../lib/servers';
import { RATE_LIMIT_WAIT_MS, parseResponseSafe } from '../lib/http';

interface LobbyProps {
  userProfile: UserProfile;
  onSelectGame: (game: GameType) => void;
  onStartQuickMatch: (game: GameType) => void;
  onCreateRoom: (game: GameType) => void;
  onJoinRoom: (roomId: string) => void;
  isSearchingMatch: boolean;
  onCancelMatchmaking: () => void;
  onOpenLogin?: () => void;
  onOpenDailyStreak?: () => void;
  onOpenLeaderboard?: () => void;
  preferredRegion?: PreferredRegionId;
  onChangeRegion?: (region: PreferredRegionId) => void;
  serverLatencyMs?: number | null;
  onPingServer?: () => void;
}

interface ActiveRoomSummary {
  id: string;
  gameType: GameType;
  region?: ServerRegionId;
  hostName?: string;
  hostAvatar?: string;
  playersCount: number;
  maxPlayers?: number;
  stage?: string;
  source?: 'local' | 'global';
  serverOrigin?: string;
}

const getRoomGameLabel = (gameType: GameType): string => {
  switch (gameType) {
    case 'fighter': return 'Cyber Brawl';
    case 'floorislava': return 'The Floor is Lava';
    case 'chutesandladders': return 'Chutes & Ladders';
    case 'tictactoe': return 'Tic-Tac-Toe';
    default: return gameType;
  }
};

const getRoomMaxPlayers = (room: ActiveRoomSummary): number => {
  if (typeof room.maxPlayers === 'number' && room.maxPlayers > 0) return room.maxPlayers;
  return room.gameType === 'floorislava' || room.gameType === 'chutesandladders' ? 4 : 2;
};

export const Lobby: React.FC<LobbyProps> = ({
  userProfile,
  onSelectGame,
  onStartQuickMatch,
  onCreateRoom,
  onJoinRoom,
  isSearchingMatch,
  onCancelMatchmaking,
  onOpenLogin,
  onOpenDailyStreak,
  onOpenLeaderboard,
  preferredRegion = 'auto',
  onChangeRegion,
  serverLatencyMs = null,
  onPingServer,
}) => {
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [localRooms, setLocalRooms] = useState<ActiveRoomSummary[]>([]);
  const [globalRooms, setGlobalRooms] = useState<GlobalRoomDoc[]>([]);
  const [isLoadingRooms, setIsLoadingRooms] = useState(false);
  const [isCloudLive, setIsCloudLive] = useState(false);
  const [regionFilter, setRegionFilter] = useState<'all' | ServerRegionId>('all');
  const [gameFilter, setGameFilter] = useState<'all' | GameType>('all');

  const rateLimitUntilRef = useRef<number>(0);

  // Fetch active rooms from local game server API
  const fetchRooms = async () => {
    if (Date.now() < rateLimitUntilRef.current) return;
    try {
      setIsLoadingRooms(true);
      const res = await fetch('/api/rooms', { cache: 'no-store' });
      const parsed = await parseResponseSafe(res);
      if (parsed.rateLimited) {
        rateLimitUntilRef.current = Date.now() + RATE_LIMIT_WAIT_MS;
        return;
      }
      if (parsed.ok && parsed.data) {
        setLocalRooms(
          (parsed.data.rooms || []).map((r: any) => ({
            ...r,
            source: 'local' as const,
            serverOrigin: window.location.origin,
          }))
        );
      }
    } catch (e) {
      console.warn('Failed to fetch rooms', e);
    } finally {
      setIsLoadingRooms(false);
    }
  };

  useEffect(() => {
    fetchRooms();
    const interval = setInterval(fetchRooms, 8000);
    return () => clearInterval(interval);
  }, []);

  // Subscribe to worldwide open rooms via Firestore real-time snapshot
  useEffect(() => {
    const unsub = subscribeGlobalOpenRooms(
      rooms => {
        setGlobalRooms(rooms);
        setIsCloudLive(true);
      },
      () => {
        setIsCloudLive(false);
      }
    );
    return () => unsub();
  }, []);

  // Merge local + global rooms deduplicated by room ID
  const mergedRooms = useMemo(() => {
    const byId = new Map<string, ActiveRoomSummary>();
    localRooms.forEach(r => {
      byId.set(r.id.toUpperCase(), r);
    });
    globalRooms.forEach(gr => {
      const key = gr.roomId.toUpperCase();
      const existing = byId.get(key);
      if (existing) {
        byId.set(key, {
          ...existing,
          region: gr.region || existing.region,
          hostName: gr.hostName || existing.hostName,
          hostAvatar: gr.hostAvatar || existing.hostAvatar,
          source: 'global',
        });
      } else {
        byId.set(key, {
          id: gr.roomId,
          gameType: gr.gameType,
          region: gr.region,
          hostName: gr.hostName,
          hostAvatar: gr.hostAvatar,
          playersCount: gr.playersCount,
          maxPlayers: gr.maxPlayers,
          source: 'global',
          serverOrigin: gr.serverOrigin,
        });
      }
    });

    return Array.from(byId.values()).filter(r => {
      if (regionFilter !== 'all' && (r.region || 'eu-west3') !== regionFilter) return false;
      if (gameFilter !== 'all' && r.gameType !== gameFilter) return false;
      return true;
    });
  }, [localRooms, globalRooms, regionFilter, gameFilter]);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCodeInput.trim().toUpperCase();
    if (!cleaned) return;
    sound.playButton();
    onJoinRoom(cleaned);
    setJoinCodeInput('');
  };

  const totalWins = userProfile.stats.tttWins + userProfile.stats.fighterWins;
  const totalMatches = totalWins + userProfile.stats.tttLosses + userProfile.stats.fighterLosses;
  const winRate = totalMatches > 0 ? Math.round((totalWins / totalMatches) * 100) : 0;

  return (
    <div className="w-full max-w-6xl mx-auto space-y-8 animate-in fade-in pb-12">
      
      {/* Hero Marquee Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-indigo-950/60 to-purple-950/40 border border-cyan-500/30 p-6 sm:p-10 shadow-2xl">
        <div className="absolute -right-16 -top-16 w-80 h-80 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -left-16 -bottom-16 w-80 h-80 bg-pink-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-2xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 text-xs font-mono">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
            <span>REAL-TIME MULTIPLAYER ARENA • LOW LATENCY WEBSOCKETS</span>
            <span className="px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-300 font-mono font-bold text-[10px] border border-pink-500/40">
              v.10.2.3
            </span>
          </div>

          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="font-arcade text-2xl sm:text-4xl text-white tracking-wide leading-tight">
              SELECT YOUR <br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-300 to-pink-500 glow-cyan">
                BATTLEGROUND
              </span>
            </h1>
            <span className="px-2.5 py-1 rounded-lg bg-slate-900/90 border border-cyan-400/50 text-cyan-300 font-mono text-xs font-bold shadow-lg shadow-cyan-500/20">
              v.10.2.3
            </span>
          </div>

          <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-cyan-500/30 backdrop-blur-sm shadow-xl">
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              <strong>Ayan Games</strong> is a modern online multiplayer gaming platform engineered with low-latency WebSockets and retro arcade aesthetics. Enjoy the online <strong>The Floor is Lava (Ages 5+)</strong> with voice cues and cute animal buddies, the classic 100-tile <strong>Chutes & Ladders</strong> board game, <strong>Tic-Tac-Toe</strong>, and <strong>Cyber Brawl</strong> (all playable instantly without signing in!). <span className="text-amber-300 font-semibold">(if you login, you will unlock new games: Education App, 3D Fighting Simulator, and Create a Game Studio!)</span>
            </p>
          </div>

          {/* Creator Attribution Callout */}
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-cyan-950/70 via-slate-900/90 to-pink-950/70 border border-cyan-400/40 shadow-lg shadow-cyan-500/10 flex items-center gap-3 text-xs sm:text-sm text-cyan-200">
            <span className="text-2xl select-none shrink-0">🎬</span>
            <div className="leading-snug">
              <span className="font-arcade text-[10px] text-pink-400 block tracking-wider uppercase mb-0.5">Creator Credit</span>
              The creator of this app is <strong className="text-white underline decoration-cyan-400">Ayan Vlog / Symphonyw10 / Ayan</strong> and also go and subscribe to his two channels!
            </div>
          </div>

          {/* Key Feature Badges */}
          <div className="flex flex-wrap items-center gap-2 pt-1 pb-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/80 border border-slate-700/80 text-[11px] font-mono text-cyan-300">
              <Wifi className="w-3 h-3 text-cyan-400" />
              Live 1v1 Rooms
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/80 border border-slate-700/80 text-[11px] font-mono text-pink-300">
              <Swords className="w-3 h-3 text-pink-400" />
              2D Fighter Engine
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/80 border border-slate-700/80 text-[11px] font-mono text-amber-300">
              <Cpu className="w-3 h-3 text-amber-400" />
              Minimax AI Bot
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/80 border border-slate-700/80 text-[11px] font-mono text-emerald-300">
              <Smartphone className="w-3 h-3 text-emerald-400" />
              Android APK & PWA
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-950/80 border border-purple-500/40 text-[11px] font-mono text-purple-300">
              <Sparkles className="w-3 h-3 text-purple-400" />
              Bonus Games with Login
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={() => {
                sound.playButton();
                if (userProfile.isLoggedIn) {
                  onSelectGame('gamemaker');
                } else {
                  onOpenLogin ? onOpenLogin() : onSelectGame('gamemaker');
                }
              }}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-purple-600 via-pink-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-purple-500/30 transition active:scale-95"
            >
              <Wand2 className="w-4 h-4 text-amber-300" />
              Create a Game {!userProfile.isLoggedIn && '🔒'}
            </button>
            <button
              onClick={() => { sound.playButton(); onSelectGame('floorislava'); }}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-yellow-400 hover:from-amber-300 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-amber-500/30 transition active:scale-95"
            >
              <Flame className="w-4 h-4 fill-current" />
              Floor is Lava (5+)
            </button>
            <button
              onClick={() => { sound.playButton(); onSelectGame('chutesandladders'); }}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-indigo-500/30 transition active:scale-95"
            >
              <span className="text-sm">🪜</span>
              Chutes & Ladders
            </button>
            <button
              onClick={() => { sound.playButton(); onStartQuickMatch('fighter'); }}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-pink-500/30 transition active:scale-95"
            >
              <Zap className="w-4 h-4 text-amber-300" />
              Quick Match: Fighter
            </button>
            <button
              onClick={() => { sound.playButton(); onStartQuickMatch('tictactoe'); }}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-cyan-500/30 transition active:scale-95"
            >
              <Zap className="w-4 h-4 text-cyan-200" />
              Quick Match: Tic-Tac-Toe
            </button>
            <PWAInstallButton variant="hero" />
          </div>
        </div>
      </div>

      {/* Matchmaking Overlay modal if searching */}
      {isSearchingMatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-cyan-500/60 rounded-3xl p-6 text-center shadow-2xl">
            <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-cyan-950 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
              <Globe className="w-8 h-8 animate-spin" />
            </div>
            <h3 className="font-arcade text-lg text-white mb-2">SEARCHING FOR OPPONENT</h3>
            <p className="text-xs text-slate-400 mb-6 font-mono">
              Connecting to live matchmaking queue. Stand by for instant pairing...
            </p>
            <button
              onClick={onCancelMatchmaking}
              className="px-6 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
            >
              Cancel Matchmaking
            </button>
          </div>
        </div>
      )}

      {/* Member Login & Game Unlock Status Banner */}
      {userProfile.isLoggedIn ? (
        <div className={`p-4 sm:p-5 rounded-3xl border shadow-xl flex flex-wrap items-center justify-between gap-4 ${
          userProfile.isCreator || userProfile.name === 'Ayan Gamer'
            ? 'bg-gradient-to-r from-amber-950/80 via-purple-950/70 to-slate-900/90 border-amber-400/70 shadow-amber-500/20'
            : 'bg-gradient-to-r from-emerald-950/70 via-slate-900/90 to-cyan-950/70 border-emerald-500/40'
        }`}>
          <div className="flex items-center gap-3.5">
            <div className={`w-11 h-11 rounded-2xl flex items-center justify-center text-xl shrink-0 ${
              userProfile.isCreator || userProfile.name === 'Ayan Gamer'
                ? 'bg-amber-500/20 border border-amber-400 text-2xl shadow-lg'
                : 'bg-emerald-500/20 border border-emerald-500/50'
            }`}>
              {userProfile.isCreator || userProfile.name === 'Ayan Gamer' ? '👑' : '🎉'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className={`font-arcade text-xs sm:text-sm ${
                  userProfile.isCreator || userProfile.name === 'Ayan Gamer' ? 'text-amber-300' : 'text-emerald-300'
                }`}>
                  {userProfile.isCreator || userProfile.name === 'Ayan Gamer' ? '👑 CREATOR RANK #1 ACTIVATED' : 'ALL BONUS GAMES UNLOCKED'}
                </span>
                <span className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold border ${
                  userProfile.isCreator || userProfile.name === 'Ayan Gamer'
                    ? 'bg-amber-500/30 text-amber-300 border-amber-400'
                    : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                }`}>
                  {userProfile.isCreator || userProfile.name === 'Ayan Gamer' ? 'Arcade Creator' : 'Active Member'}
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5 font-sans">
                Logged in as <strong className="text-amber-300">{userProfile.name}</strong> ({userProfile.email || 'Verified User'}). {userProfile.isCreator || userProfile.name === 'Ayan Gamer' ? 'You hold the official #1 Creator Rank across all Ayan Games leaderboards!' : 'Your access to BrainQuest Education, Cyber Clash 3D Simulator, and ArcadeMaker Game Studio is active!'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { sound.playButton(); onSelectGame('education'); }}
              className="px-3 py-1.5 rounded-xl bg-emerald-950/80 hover:bg-emerald-900/80 border border-emerald-500/40 text-emerald-300 text-xs font-semibold transition"
            >
              🎓 Education
            </button>
            <button
              onClick={() => { sound.playButton(); onSelectGame('fighter3d'); }}
              className="px-3 py-1.5 rounded-xl bg-cyan-950/80 hover:bg-cyan-900/80 border border-cyan-500/40 text-cyan-300 text-xs font-semibold transition"
            >
              🧊 3D Fighter
            </button>
            <button
              onClick={() => { sound.playButton(); onSelectGame('gamemaker'); }}
              className="px-3 py-1.5 rounded-xl bg-purple-950/80 hover:bg-purple-900/80 border border-purple-500/40 text-purple-300 text-xs font-semibold transition"
            >
              ✨ Game Maker
            </button>
          </div>
        </div>
      ) : (
        <div 
          onClick={() => { sound.playButton(); onOpenLogin?.(); }}
          className="group cursor-pointer p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-amber-950/50 via-slate-900/90 to-purple-950/50 border border-amber-500/40 hover:border-amber-400/80 shadow-xl flex flex-wrap items-center justify-between gap-4 transition-all duration-300 hover:shadow-amber-500/10"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/50 flex items-center justify-center text-xl shrink-0 group-hover:scale-105 transition-transform">
              🔐
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-arcade text-xs sm:text-sm text-amber-300">
                  NEW GAMES READY TO UNLOCK
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-[10px] font-mono text-amber-300">
                  Login Required
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5 font-sans">
                <strong className="text-amber-200">(if you login, you will unlock new games)</strong> — Sign in with your Gmail to get instant access to the <strong>Education App</strong>, <strong>3D Fighting Simulator</strong>, and <strong>Create a Game Studio</strong>!
              </p>
            </div>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              sound.playButton();
              onOpenLogin?.();
            }}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-bold text-xs uppercase tracking-wider shadow-lg shadow-amber-500/20 transition active:scale-95 shrink-0"
          >
            Log In to Unlock Games →
          </button>
        </div>
      )}

      {/* Daily Streak & Leaderboard Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Daily Streak Card */}
        <div 
          onClick={() => {
            sound.playButton();
            onOpenDailyStreak?.();
          }}
          className="cursor-pointer group relative overflow-hidden rounded-3xl bg-gradient-to-br from-amber-950/40 via-slate-900/90 to-orange-950/30 border border-amber-500/40 hover:border-amber-400 p-5 shadow-xl transition-all duration-300 hover:shadow-2xl hover:shadow-amber-500/10 active:scale-[0.99]"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-500/50 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                🔥
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-arcade text-xs text-amber-300">
                    DAILY STREAK
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono font-bold text-[10px] border border-amber-500/40">
                    {userProfile.dailyStreak?.currentStreak || 1} DAYS
                  </span>
                  {!userProfile.dailyStreak?.claimedToday && (
                    <span className="px-2 py-0.5 rounded-full bg-red-500/30 text-red-300 font-mono text-[9px] animate-pulse border border-red-500/40">
                      REWARD READY
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  Arcade Balance: <strong className="text-amber-300 font-mono">{userProfile.dailyStreak?.totalCoins || 100} Coins</strong> • Day 7 Legend Trophy!
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                sound.playButton();
                onOpenDailyStreak?.();
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider shrink-0 transition shadow-lg ${
                !userProfile.dailyStreak?.claimedToday
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 text-slate-950 animate-bounce shadow-amber-500/30'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
              }`}
            >
              {!userProfile.dailyStreak?.claimedToday ? 'Claim Coins' : 'View Calendar'}
            </button>
          </div>
        </div>

        {/* Global Leaderboard Card */}
        <div 
          onClick={() => {
            sound.playButton();
            onOpenLeaderboard?.();
          }}
          className="cursor-pointer group relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950/40 via-slate-900/90 to-purple-950/30 border border-indigo-500/40 hover:border-cyan-400 p-5 shadow-xl transition-all duration-300 hover:shadow-2xl hover:shadow-indigo-500/10 active:scale-[0.99]"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-500/50 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                🏆
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-arcade text-xs text-indigo-300">
                    GLOBAL LEADERBOARD
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-mono font-bold text-[10px] border border-cyan-500/40">
                    TOP FIGHTERS
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  #1 Champion: <strong className="text-amber-300 font-arcade text-[11px]">Ayan Gamer (Creator Rank #1) 👑</strong>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                sound.playButton();
                onOpenLeaderboard?.();
              }}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 text-white font-bold text-xs uppercase tracking-wider shrink-0 transition shadow-lg shadow-cyan-500/20"
            >
              View Ranks →
            </button>
          </div>
        </div>
      </div>

      {/* Game Selection Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        
        {/* Game 1: Tic-Tac-Toe Card */}
        <div className="group relative rounded-3xl bg-slate-900/80 border border-cyan-500/30 hover:border-cyan-400/80 p-6 flex flex-col justify-between transition-all duration-300 hover:shadow-2xl hover:shadow-cyan-500/20">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-2xl bg-cyan-950/80 border border-cyan-500/40 flex items-center justify-center text-cyan-400 group-hover:scale-110 transition-transform">
                <Grid3X3 className="w-6 h-6" />
              </div>
              <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-cyan-950 text-cyan-300 border border-cyan-500/30">
                CLASSIC TACTICS
              </span>
            </div>

            <div>
              <h2 className="font-arcade text-lg text-white group-hover:text-cyan-300 transition-colors">
                TIC-TAC-TOE NEON
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Clean neon grid featuring real-time online 1v1 lobbies, 3-tier minimax AI (Easy, Medium, Unbeatable), and local pass & play.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-slate-300">
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Online Rooms
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Minimax Bot
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Pass & Play
              </span>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-800/80 flex items-center gap-2">
            <button
              onClick={() => { sound.playButton(); onSelectGame('tictactoe'); }}
              className="flex-1 py-2.5 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/25 transition active:scale-95"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Play Tic-Tac-Toe
            </button>
            <button
              onClick={() => { sound.playButton(); onCreateRoom('tictactoe'); }}
              title="Create Online Room"
              className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-xs font-semibold flex items-center gap-1 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Room
            </button>
          </div>
        </div>

        {/* Game 2: Cyber Brawl Fighter Card */}
        <div className="group relative rounded-3xl bg-slate-900/80 border border-pink-500/30 hover:border-pink-400/80 p-6 flex flex-col justify-between transition-all duration-300 hover:shadow-2xl hover:shadow-pink-500/20">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-2xl bg-pink-950/80 border border-pink-500/40 flex items-center justify-center text-pink-400 group-hover:scale-110 transition-transform">
                <Swords className="w-6 h-6" />
              </div>
              <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-pink-950 text-pink-300 border border-pink-500/30">
                2D ARCADE BRAWLER
              </span>
            </div>

            <div>
              <h2 className="font-arcade text-lg text-white group-hover:text-pink-300 transition-colors">
                CYBER BRAWL ARENA
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Arcade fighting game with 4 unique characters, projectile clashes, Super finishers, combos, and online matchmaking.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-slate-300">
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ 4 Champions
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Super EX Finishers
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Online 1v1
              </span>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-800/80 flex items-center gap-2">
            <button
              onClick={() => { sound.playButton(); onSelectGame('fighter'); }}
              className="flex-1 py-2.5 px-3 rounded-xl bg-pink-500 hover:bg-pink-400 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-pink-500/25 transition active:scale-95"
            >
              <Swords className="w-3.5 h-3.5" />
              Play Brawl
            </button>
            <button
              onClick={() => { sound.playButton(); onCreateRoom('fighter'); }}
              title="Create Online Room"
              className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-pink-300 text-xs font-semibold flex items-center gap-1 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Room
            </button>
          </div>
        </div>

        {/* Game 3: BrainQuest Education App (Unlocked with Login) */}
        <div className={`group relative rounded-3xl p-6 flex flex-col justify-between transition-all duration-300 ${
          userProfile.isLoggedIn 
            ? 'bg-slate-900/80 border border-emerald-500/40 hover:border-emerald-400/80 hover:shadow-2xl hover:shadow-emerald-500/20' 
            : 'bg-slate-900/50 border border-slate-800 opacity-90'
        }`}>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-2xl bg-emerald-950/80 border border-emerald-500/40 flex items-center justify-center text-emerald-400 group-hover:scale-110 transition-transform">
                <GraduationCap className="w-6 h-6" />
              </div>
              <span className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold flex items-center gap-1 ${
                userProfile.isLoggedIn 
                  ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/30' 
                  : 'bg-amber-950/60 text-amber-300 border border-amber-500/30'
              }`}>
                {userProfile.isLoggedIn ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                {userProfile.isLoggedIn ? 'UNLOCKED' : 'LOGIN UNLOCK'}
              </span>
            </div>

            <div>
              <h2 className="font-arcade text-lg text-white group-hover:text-emerald-300 transition-colors">
                BRAINQUEST EDUCATION
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Interactive STEM speed quiz arena covering Math, Science, Coding, and Geography with score streaks and audio feedback!
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-slate-300">
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Math & Logic
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Science & Cosmos
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Coding Quiz
              </span>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-800/80">
            {userProfile.isLoggedIn ? (
              <button
                onClick={() => { sound.playButton(); onSelectGame('education'); }}
                className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 transition active:scale-95"
              >
                <GraduationCap className="w-4 h-4" />
                Play BrainQuest
              </button>
            ) : (
              <button
                onClick={() => { sound.playButton(); onOpenLogin?.(); }}
                className="w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-emerald-950/80 hover:border-emerald-500/60 border border-slate-700 text-emerald-300 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-95"
              >
                <Lock className="w-3.5 h-3.5" />
                Sign In to Unlock
              </button>
            )}
          </div>
        </div>

        {/* Game 4: Cyber Clash 3D Simulator (Unlocked with Login) */}
        <div className={`group relative rounded-3xl p-6 flex flex-col justify-between transition-all duration-300 ${
          userProfile.isLoggedIn 
            ? 'bg-slate-900/80 border border-cyan-500/40 hover:border-cyan-400/80 hover:shadow-2xl hover:shadow-cyan-500/20' 
            : 'bg-slate-900/50 border border-slate-800 opacity-90'
        }`}>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-2xl bg-cyan-950/80 border border-cyan-500/40 flex items-center justify-center text-cyan-400 group-hover:scale-110 transition-transform">
                <Box className="w-6 h-6" />
              </div>
              <span className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold flex items-center gap-1 ${
                userProfile.isLoggedIn 
                  ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/30' 
                  : 'bg-amber-950/60 text-amber-300 border border-amber-500/30'
              }`}>
                {userProfile.isLoggedIn ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                {userProfile.isLoggedIn ? 'UNLOCKED' : 'LOGIN UNLOCK'}
              </span>
            </div>

            <div>
              <h2 className="font-arcade text-lg text-white group-hover:text-cyan-300 transition-colors">
                CYBER CLASH 3D
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Full Three.js real-time 3D fighting simulator. Jump, punch, kick, fire plasma projectiles, and deflect with 3D energy shields!
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-slate-300">
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Three.js 3D Engine
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ 3D Plasma Orbs
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Dynamic Camera
              </span>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-800/80">
            {userProfile.isLoggedIn ? (
              <button
                onClick={() => { sound.playButton(); onSelectGame('fighter3d'); }}
                className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/25 transition active:scale-95"
              >
                <Box className="w-4 h-4" />
                Enter 3D Arena
              </button>
            ) : (
              <button
                onClick={() => { sound.playButton(); onOpenLogin?.(); }}
                className="w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-cyan-950/80 hover:border-cyan-500/60 border border-slate-700 text-cyan-300 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-95"
              >
                <Lock className="w-3.5 h-3.5" />
                Sign In to Unlock
              </button>
            )}
          </div>
        </div>

        {/* Game 5: ArcadeMaker Game Studio (Unlocked with Login) */}
        <div className={`group relative rounded-3xl p-6 flex flex-col justify-between transition-all duration-300 md:col-span-2 lg:col-span-1 ${
          userProfile.isLoggedIn 
            ? 'bg-slate-900/80 border border-purple-500/40 hover:border-purple-400/80 hover:shadow-2xl hover:shadow-purple-500/20' 
            : 'bg-slate-900/50 border border-slate-800 opacity-90'
        }`}>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-2xl bg-purple-950/80 border border-purple-500/40 flex items-center justify-center text-purple-400 group-hover:scale-110 transition-transform">
                <Wand2 className="w-6 h-6" />
              </div>
              <span className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold flex items-center gap-1 ${
                userProfile.isLoggedIn 
                  ? 'bg-purple-950 text-purple-300 border border-purple-500/30' 
                  : 'bg-amber-950/60 text-amber-300 border border-amber-500/30'
              }`}>
                {userProfile.isLoggedIn ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                {userProfile.isLoggedIn ? 'UNLOCKED' : 'LOGIN UNLOCK'}
              </span>
            </div>

            <div>
              <h2 className="font-arcade text-lg text-white group-hover:text-purple-300 transition-colors">
                ARCADEMAKER: CREATE A GAME
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Build your custom 2D arena game! Adjust speed, jump physics, themes, weapons, and playtest live in the 60 FPS studio emulator.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-slate-300">
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Physics Customizer
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ 60 FPS Playtester
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ JSON Export
              </span>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-800/80">
            {userProfile.isLoggedIn ? (
              <button
                onClick={() => { sound.playButton(); onSelectGame('gamemaker'); }}
                className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-purple-600 via-pink-600 to-indigo-600 hover:from-purple-500 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-purple-500/25 transition active:scale-95"
              >
                <Wand2 className="w-4 h-4" />
                Open Game Creator
              </button>
            ) : (
              <button
                onClick={() => { sound.playButton(); onOpenLogin?.(); }}
                className="w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-purple-950/80 hover:border-purple-500/60 border border-slate-700 text-purple-300 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-95"
              >
                <Lock className="w-3.5 h-3.5" />
                Sign In to Unlock
              </button>
            )}
          </div>
        </div>

        {/* Game 6: Floor is Lava (Kids 5+ Online - No Sign In Required!) */}
        <div className="group relative rounded-3xl bg-slate-900/80 border border-amber-500/40 hover:border-amber-400 p-6 flex flex-col justify-between transition-all duration-300 hover:shadow-2xl hover:shadow-amber-500/20">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-2xl bg-amber-950/80 border border-amber-500/40 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
                <Flame className="w-6 h-6 animate-pulse" />
              </div>
              <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-amber-950 text-amber-300 border border-amber-500/40">
                AGES 5+ • NO SIGN IN
              </span>
            </div>

            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xl">🌋</span>
                <h2 className="font-arcade text-lg text-white group-hover:text-amber-300 transition-colors">
                  THE FLOOR IS LAVA!
                </h2>
              </div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Super fun online game made for 5-year-olds! Jump on couches, cushions & rocks before the lava rises. Includes speech voice cues, cute animal buddies, cookies & online rooms!
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-slate-300">
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ 6 Cute Buddies (Dino, Bear, Bunny)
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Voice & Audio Cues
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Online Rooms & Solo
              </span>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-800/80 flex items-center gap-2">
            <button
              onClick={() => { sound.playButton(); onSelectGame('floorislava'); }}
              className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-yellow-400 hover:from-amber-300 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-amber-500/25 transition active:scale-95"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Play Floor is Lava
            </button>
            <button
              onClick={() => { sound.playButton(); onCreateRoom('floorislava'); }}
              title="Create Online Room"
              className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-xs font-semibold flex items-center gap-1 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Room
            </button>
          </div>
        </div>

        {/* Game 7: Chutes and Ladders (Classic 1-100 Board Game - No Sign In Required!) */}
        <div className="group relative rounded-3xl bg-slate-900/80 border border-indigo-500/40 hover:border-indigo-400 p-6 flex flex-col justify-between transition-all duration-300 hover:shadow-2xl hover:shadow-indigo-500/20">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-2xl bg-indigo-950/80 border border-indigo-500/40 flex items-center justify-center text-indigo-400 group-hover:scale-110 transition-transform">
                <span className="text-2xl">🪜</span>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-indigo-950 text-indigo-300 border border-indigo-500/40">
                100 SQUARES • NO SIGN IN
              </span>
            </div>

            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xl">🛝</span>
                <h2 className="font-arcade text-lg text-white group-hover:text-indigo-300 transition-colors">
                  CHUTES & LADDERS
                </h2>
              </div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                The classic 100-tile family board game! Spin the colorful wheel (1-6), climb ladders with good deeds, avoid slippery chutes, and race to square 100 against friends or friendly bots.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-slate-300">
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Authentic 1-100 Board
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Interactive Spinner Wheel
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
                ✓ Solo vs Bots & Pass & Play
              </span>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-800/80 flex items-center gap-2">
            <button
              onClick={() => { sound.playButton(); onSelectGame('chutesandladders'); }}
              className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/25 transition active:scale-95"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Play Chutes & Ladders
            </button>
            <button
              onClick={() => { sound.playButton(); onCreateRoom('chutesandladders'); }}
              title="Create Online Room"
              className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-indigo-300 text-xs font-semibold flex items-center gap-1 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Room
            </button>
          </div>
        </div>

      </div>

      {/* Platform & Game Description Section */}
      <div className="rounded-3xl bg-slate-900/70 border border-slate-800 p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-cyan-400" />
            <h3 className="font-arcade text-sm sm:text-base text-white">GAME DESCRIPTIONS & SYSTEM GUIDE</h3>
          </div>
          <span className="text-xs font-mono text-slate-400">
            Real-Time Server Rules • Tactical Combat Specs
          </span>
        </div>

        {/* Creator Channel Shoutout Card */}
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-950/30 via-slate-950 to-pink-950/30 border border-amber-500/30 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-xl shrink-0">
            👑
          </div>
          <div className="text-xs text-slate-300">
            <span className="font-arcade text-[10px] text-amber-400 uppercase tracking-wider block mb-0.5">Official Creator</span>
            The creator of this app is <strong className="text-amber-200">Ayan Vlog / Symphonyw10 / Ayan</strong> and also go and subscribe to his two channels!
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Tic-Tac-Toe Description */}
          <div className="space-y-3 p-5 rounded-2xl bg-slate-950/70 border border-cyan-500/20">
            <div className="flex items-center gap-2">
              <Grid3X3 className="w-5 h-5 text-cyan-400" />
              <h4 className="font-arcade text-xs text-white">TIC-TAC-TOE NEON MANUAL</h4>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed font-sans">
              A high-precision cyberpunk recreation of the timeless 3×3 tactical grid. Players take turns claiming cells with glowing <strong>X</strong> and <strong>O</strong> symbols with dynamic turn timers and victory celebrations.
            </p>
            <div className="space-y-1.5 text-xs font-mono text-slate-400">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 mt-0.5 shrink-0" />
                <span><strong>Multiplayer Engine:</strong> Real-time room matchmaking with turn validation and live chat taunts.</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 mt-0.5 shrink-0" />
                <span><strong>AI Intelligence:</strong> Features 3 tiers: Easy, Medium, and <em>Minimax Hard</em> (mathematically computed unbeatable pathfinding).</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 mt-0.5 shrink-0" />
                <span><strong>Pass & Play:</strong> Play with a friend locally on the same device with alternating turns.</span>
              </div>
            </div>
          </div>

          {/* Cyber Brawl Fighter Description */}
          <div className="space-y-3 p-5 rounded-2xl bg-slate-950/70 border border-pink-500/20">
            <div className="flex items-center gap-2">
              <Swords className="w-5 h-5 text-pink-400" />
              <h4 className="font-arcade text-xs text-white">CYBER BRAWL COMBAT MANUAL</h4>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed font-sans">
              An arcade 2D fighting arena rendered at 60 FPS with physics knockback, hit-stuns, guard deflection, and a 3-round best-of-three championship structure.
            </p>
            <div className="space-y-1.5 text-xs font-mono text-slate-400">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-pink-400 mt-0.5 shrink-0" />
                <span><strong>4 Playable Champions:</strong> Ryuu (Ninja), Blaze (Brawler), Nova (Valkyrie), and Titan (Iron Colossus).</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-pink-400 mt-0.5 shrink-0" />
                <span><strong>Attack Arsenal:</strong> Light Jabs, Heavy Arc Kicks, Projectile Blasts, and 100% EX Super Finishers.</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-pink-400 mt-0.5 shrink-0" />
                <span><strong>Guard Barrier:</strong> Hold block to deflect 80% of incoming damage with energy sparks.</span>
              </div>
            </div>
          </div>

          {/* BrainQuest Education Description */}
          <div className="space-y-3 p-5 rounded-2xl bg-slate-950/70 border border-emerald-500/20">
            <div className="flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-emerald-400" />
              <h4 className="font-arcade text-xs text-white">BRAINQUEST STEM EDUCATION MANUAL</h4>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed font-sans">
              Unlocked upon signing in! A fast-paced intellectual speed quiz designed to train cognitive agility across 4 core STEM disciplines.
            </p>
            <div className="space-y-1.5 text-xs font-mono text-slate-400">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                <span><strong>4 Disciplines:</strong> Mental Math calculation, Quantum & Classical Science, Coding algorithms, and World Geography.</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                <span><strong>Streak Multiplier:</strong> Answer consecutive questions correctly to compound bonus points.</span>
              </div>
            </div>
          </div>

          {/* Cyber Clash 3D Simulator Description */}
          <div className="space-y-3 p-5 rounded-2xl bg-slate-950/70 border border-cyan-500/20">
            <div className="flex items-center gap-2">
              <Box className="w-5 h-5 text-cyan-400" />
              <h4 className="font-arcade text-xs text-white">CYBER CLASH 3D SIMULATOR MANUAL</h4>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed font-sans">
              Unlocked upon signing in! A 3D spatial combat simulation powered by Three.js with real-time shadow casting, camera tracking, and physics collisions.
            </p>
            <div className="space-y-1.5 text-xs font-mono text-slate-400">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 mt-0.5 shrink-0" />
                <span><strong>Full 3D Movement:</strong> WASD positional maneuvering on a 360° cyber ring.</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 mt-0.5 shrink-0" />
                <span><strong>Combat Mechanics:</strong> Jumping, physical boxing punches, spinning kicks, and firing glowing 3D plasma orbs.</span>
              </div>
            </div>
          </div>

          {/* ArcadeMaker Game Studio Description */}
          <div className="space-y-3 p-5 rounded-2xl bg-slate-950/70 border border-purple-500/20 md:col-span-2">
            <div className="flex items-center gap-2">
              <Wand2 className="w-5 h-5 text-purple-400" />
              <h4 className="font-arcade text-xs text-white">ARCADEMAKER: CREATE A GAME STUDIO MANUAL</h4>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed font-sans">
              Unlocked upon signing in! A complete in-browser game design studio. Choose between Fighter, Crystal Collector, or Survival genres, customize player speed, jump power, colors, weapons, and test instantly in the 60 FPS emulator.
            </p>
            <div className="space-y-1.5 text-xs font-mono text-slate-400">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 mt-0.5 shrink-0" />
                <span><strong>Physics Sliders:</strong> Tune gravity from zero-g to heavy-gravity, boost jump power, and adjust movement velocity.</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 mt-0.5 shrink-0" />
                <span><strong>Export & Share:</strong> 1-click JSON configuration export to save your creation or share it with friends.</span>
              </div>
            </div>
          </div>
        </div>

        {/* Universal Controls & Platform Guide */}
        <div className="pt-4 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs font-mono">
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
            <span className="text-cyan-400 font-bold block">⌨️ Desktop Keyboard</span>
            <span className="text-slate-400 text-[11px] block">
              P1: WASD (Move) + F (Punch) + G (Kick) + H (Special) + V (Super) + B (Block)
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
            <span className="text-pink-400 font-bold block">📱 Mobile & Touch</span>
            <span className="text-slate-400 text-[11px] block">
              Responsive virtual on-screen D-Pad and responsive action buttons on phones & tablets.
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
            <span className="text-emerald-400 font-bold block">📦 Android APK & Play Store</span>
            <span className="text-slate-400 text-[11px] block">
              Direct `.apk` download and WebAPK 1-tap install available right from the home page.
            </span>
          </div>
        </div>
      </div>

      {/* Online Hub: Join Room with Code + Active Rooms */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Join by Code Box */}
        <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between">
          <div>
            <h3 className="font-cyber font-bold text-base text-white mb-1 flex items-center gap-2">
              <Globe className="w-4 h-4 text-cyan-400" />
              Join Room with Code
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Enter a 4 to 8 character room code shared by a friend.
            </p>
          </div>

          <form onSubmit={handleJoinSubmit} className="space-y-3">
            <input
              type="text"
              placeholder="e.g. ROOM_401"
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 font-mono text-center tracking-wider text-sm text-white outline-none"
              maxLength={12}
            />
            <button
              type="submit"
              disabled={!joinCodeInput.trim()}
              className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-cyan-500 hover:text-slate-950 disabled:opacity-40 text-slate-200 font-bold text-xs uppercase tracking-wider transition active:scale-95"
            >
              Join Battle Room
            </button>
          </form>
        </div>

        {/* Live Worldwide Active Rooms Browser */}
        <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 md:col-span-2 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-cyber font-bold text-base text-white flex items-center gap-2">
                <Globe className="w-4 h-4 text-cyan-400" />
                Worldwide Live Rooms
              </h3>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                isCloudLive
                  ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-300'
                  : 'bg-slate-800 border-slate-700 text-slate-400'
              }`}>
                {isCloudLive ? '● Global Cloud Live' : 'Local Server'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400 px-2 py-1 rounded-lg bg-slate-950 border border-slate-800">
                <Wifi className="w-3 h-3" />
                {serverLatencyMs !== null ? `${serverLatencyMs} ms` : 'Online'}
              </span>
              <button
                type="button"
                onClick={() => { sound.playButton(); fetchRooms(); onPingServer?.(); }}
                className="text-xs text-slate-300 hover:text-cyan-400 font-mono transition inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-950 border border-slate-800"
              >
                <RefreshCw className={`w-3 h-3 ${isLoadingRooms ? 'animate-spin' : ''}`} />
                {isLoadingRooms ? 'Syncing' : 'Refresh'}
              </button>
            </div>
          </div>

          {/* Hosting Server Selector */}
          {onChangeRegion && (
            <div className="flex flex-wrap items-center gap-1.5 p-2.5 rounded-2xl bg-slate-950/80 border border-slate-800/80">
              <span className="text-[10px] font-mono uppercase text-slate-400 mr-1">Your Server:</span>
              <button
                type="button"
                onClick={() => { sound.playButton(); onChangeRegion('auto'); }}
                className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold border transition ${
                  preferredRegion === 'auto'
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                🌐 Auto ({getRegionMeta(resolveConcreteRegion('auto')).flag})
              </button>
              {GAME_SERVER_REGIONS.map(srv => (
                <button
                  key={srv.id}
                  type="button"
                  onClick={() => { sound.playButton(); onChangeRegion(srv.id); }}
                  className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold border transition ${
                    preferredRegion === srv.id
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {srv.flag} {srv.label}
                </button>
              ))}
            </div>
          )}

          {/* Region & Game Filters */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRegionFilter('all')}
              className={`px-2 py-1 rounded-md text-[10px] font-mono border transition ${
                regionFilter === 'all'
                  ? 'bg-indigo-500/20 border-indigo-400 text-indigo-200'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              All Regions
            </button>
            {GAME_SERVER_REGIONS.map(srv => (
              <button
                key={srv.id}
                type="button"
                onClick={() => setRegionFilter(srv.id)}
                className={`px-2 py-1 rounded-md text-[10px] font-mono border transition ${
                  regionFilter === srv.id
                    ? 'bg-indigo-500/20 border-indigo-400 text-indigo-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {srv.flag} {srv.label}
              </button>
            ))}
            <span className="w-px h-4 bg-slate-800 mx-1 hidden sm:inline-block" />
            {(['all', 'tictactoe', 'fighter', 'floorislava', 'chutesandladders'] as const).map(gf => (
              <button
                key={gf}
                type="button"
                onClick={() => setGameFilter(gf)}
                className={`px-2 py-1 rounded-md text-[10px] font-mono border transition ${
                  gameFilter === gf
                    ? 'bg-pink-500/20 border-pink-400 text-pink-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {gf === 'all' ? 'All Games' : getRoomGameLabel(gf)}
              </button>
            ))}
          </div>

          {mergedRooms.length === 0 ? (
            <div className="p-7 rounded-2xl bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400">
              <p className="mb-2">No matching rooms open across the world right now.</p>
              <p className="text-slate-500">
                Sign in and click <strong>"+ Room"</strong> above to publish a global room visible to players worldwide!
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {mergedRooms.map((room) => {
                const maxPlayers = getRoomMaxPlayers(room);
                const isFull = room.playersCount >= maxPlayers;
                const regionMeta = getRegionMeta(room.region);
                const isRemoteServer =
                  Boolean(room.serverOrigin) && room.serverOrigin !== window.location.origin;

                return (
                  <div
                    key={room.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-950 border border-slate-800/80 hover:border-cyan-500/40 transition"
                  >
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-arcade text-xs text-cyan-400">{room.id}</span>
                      <span className="text-xs font-medium text-slate-200">
                        {getRoomGameLabel(room.gameType)}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-slate-300 font-mono">
                        {regionMeta.flag} {regionMeta.label}
                      </span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-md font-mono border ${
                        room.source === 'global'
                          ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}>
                        {room.source === 'global' ? 'Global Cloud' : 'Local Server'}
                      </span>
                      {room.hostName && (
                        <span className="text-[10px] text-slate-400 font-mono">
                          {room.hostAvatar || '🎮'} {room.hostName}
                        </span>
                      )}
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 font-mono">
                        {room.playersCount}/{maxPlayers}
                      </span>
                    </div>

                    {isRemoteServer ? (
                      <a
                        href={room.serverOrigin}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs inline-flex items-center gap-1 transition"
                      >
                        Server <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <button
                        onClick={() => { sound.playButton(); onJoinRoom(room.id); }}
                        disabled={isFull}
                        className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-30 text-white font-bold text-xs transition"
                      >
                        {isFull ? 'Full' : 'Join'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Player Career Stats Card */}
      <div className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="text-4xl p-3 bg-slate-950 rounded-2xl border border-slate-800 select-none">
            {userProfile.avatar}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="font-cyber font-bold text-lg text-white">{userProfile.name}</h4>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40">
                PRO GAMER
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Total Career Record: <strong className="text-emerald-400">{totalWins}W</strong> - <strong className="text-rose-400">{userProfile.stats.tttLosses + userProfile.stats.fighterLosses}L</strong> ({winRate}% Win Rate)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 sm:gap-8 font-mono text-center">
          <div>
            <span className="block text-[10px] uppercase text-slate-500">Tic-Tac-Toe</span>
            <span className="text-sm font-bold text-cyan-400">{userProfile.stats.tttWins} Wins</span>
          </div>
          <div className="w-[1px] h-8 bg-slate-800" />
          <div>
            <span className="block text-[10px] uppercase text-slate-500">Cyber Brawl</span>
            <span className="text-sm font-bold text-pink-400">{userProfile.stats.fighterWins} Wins</span>
          </div>
          <div className="w-[1px] h-8 bg-slate-800" />
          <div>
            <span className="block text-[10px] uppercase text-slate-500">Win Streak</span>
            <span className="text-sm font-bold text-amber-400">🔥 {userProfile.stats.winStreak}</span>
          </div>
        </div>
      </div>

    </div>
  );
};
