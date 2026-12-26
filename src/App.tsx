/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { GameType, UserProfile, RoomPlayer, TTTState } from './types';
import { socket } from './services/socket';
import { sound } from './services/audio';
import { music } from './services/music';
import { fetchJsonWithRateLimitWait } from './lib/http';
import { Header } from './components/Header';
import { Lobby } from './components/Lobby';
import { TicTacToeGame } from './components/TicTacToe/TicTacToeGame';
import { FighterGame } from './components/Fighter/FighterGame';
import { EducationApp } from './components/Education/EducationApp';
import { Fighter3DGame } from './components/Fighter3D/Fighter3DGame';
import { GameMakerStudio } from './components/GameMaker/GameMakerStudio';
import { FloorIsLavaGame } from './components/FloorIsLava/FloorIsLavaGame';
import { ChutesAndLaddersGame } from './components/ChutesAndLadders/ChutesAndLaddersGame';
import {
  LoginModal,
  PENDING_GMAIL_VERIFY_KEY,
  PendingGmailVerifyState,
} from './components/LoginModal';
import { StatsModal } from './components/StatsModal';
import { DailyStreakModal } from './components/DailyStreakModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { FloatingWhatsApp } from './components/FloatingWhatsApp';
import { CommentsSection } from './components/CommentsSection';
import { ContactForm } from './components/ContactForm';
import {
  subscribeAuthState,
  signOutFirebase,
  publishGlobalRoom,
  updateGlobalRoomCount,
  closeGlobalRoom,
  syncUserProfileToFirestore,
  syncPublicLeaderboardToFirestore,
} from './lib/firebase';
import {
  PreferredRegionId,
  getSavedPreferredRegion,
  savePreferredRegion,
  resolveConcreteRegion,
  measureServerLatencyMs,
} from './lib/servers';

const DEFAULT_PROFILE: UserProfile = {
  name: 'CyberAce',
  avatar: '🎮',
  stats: {
    tttWins: 0,
    tttLosses: 0,
    tttDraws: 0,
    fighterWins: 0,
    fighterLosses: 0,
    winStreak: 0,
  },
  dailyStreak: {
    currentStreak: 1,
    bestStreak: 1,
    lastClaimDate: '',
    claimedToday: false,
    totalCoins: 100,
  },
};

export default function App() {
  // User Profile
  const [userProfile, setUserProfile] = useState<UserProfile>(() => {
    try {
      const savedStr = localStorage.getItem('arcadeverse_profile');
      if (savedStr) {
        const saved = JSON.parse(savedStr);
        const todayStr = new Date().toISOString().split('T')[0];
        const streak = saved.dailyStreak || {
          currentStreak: 1,
          bestStreak: 1,
          lastClaimDate: '',
          claimedToday: false,
          totalCoins: 100,
        };

        // Check if claimed today or missed days
        if (streak.lastClaimDate === todayStr) {
          streak.claimedToday = true;
        } else if (streak.lastClaimDate) {
          const lastDate = new Date(streak.lastClaimDate);
          const currentDate = new Date(todayStr);
          const diffDays = Math.round((currentDate.getTime() - lastDate.getTime()) / (1000 * 3600 * 24));
          if (diffDays > 1) {
            // Streak broken, reset to 1
            streak.currentStreak = 1;
            streak.claimedToday = false;
          } else {
            // Consecutive next day
            streak.claimedToday = false;
          }
        } else {
          streak.claimedToday = false;
        }

        return {
          ...DEFAULT_PROFILE,
          ...saved,
          dailyStreak: streak,
        };
      }
    } catch (e) {
      console.warn('Failed to load profile', e);
    }
    return DEFAULT_PROFILE;
  });

  // Save profile changes
  const handleUpdateProfile = (newProfile: UserProfile) => {
    setUserProfile(newProfile);
    try {
      localStorage.setItem('arcadeverse_profile', JSON.stringify(newProfile));
    } catch (e) {
      console.warn('Failed to save profile', e);
    }
  };

  // Connection State
  const [isConnected, setIsConnected] = useState(false);

  // Active Game State
  const [activeGame, setActiveGame] = useState<GameType | null>(null);

  // Online Room State
  const [onlineRoomId, setOnlineRoomId] = useState<string | null>(null);
  const [onlinePlayerIndex, setOnlinePlayerIndex] = useState<number>(0);
  const [onlinePlayers, setOnlinePlayers] = useState<RoomPlayer[]>([]);
  const [onlineTTTState, setOnlineTTTState] = useState<TTTState | null>(null);
  const myPlayerIdRef = useRef<string | null>(null);
  const [isSearchingMatch, setIsSearchingMatch] = useState(false);
  const [searchingGameType, setSearchingGameType] = useState<GameType | null>(null);

  // Notification Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Stats Modal
  const [showStatsModal, setShowStatsModal] = useState(false);

  // Daily Streak Modal
  const [showDailyStreakModal, setShowDailyStreakModal] = useState(false);

  // Leaderboard Modal
  const [showLeaderboardModal, setShowLeaderboardModal] = useState(false);

  // Login Modal & 24-hour Gmail verification state
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [openLoginInVerifyMode, setOpenLoginInVerifyMode] = useState(false);
  const [pendingGmailVerify, setPendingGmailVerify] = useState<PendingGmailVerifyState | null>(() => {
    try {
      const raw = localStorage.getItem(PENDING_GMAIL_VERIFY_KEY);
      return raw ? (JSON.parse(raw) as PendingGmailVerifyState) : null;
    } catch {
      return null;
    }
  });
  const [verifyNowTick, setVerifyNowTick] = useState(() => Date.now());

  // Global Server Region & Latency State
  const [preferredRegion, setPreferredRegion] = useState<PreferredRegionId>(() => getSavedPreferredRegion());
  const [serverLatencyMs, setServerLatencyMs] = useState<number | null>(null);

  // Refs for socket callbacks
  const userProfileRef = useRef<UserProfile>(userProfile);
  const preferredRegionRef = useRef<PreferredRegionId>(preferredRegion);
  const onlineRoomIdRef = useRef<string | null>(onlineRoomId);
  const onlinePlayerIndexRef = useRef<number>(onlinePlayerIndex);
  const onlineGameTypeRef = useRef<GameType | null>(activeGame);

  useEffect(() => { userProfileRef.current = userProfile; }, [userProfile]);
  useEffect(() => { preferredRegionRef.current = preferredRegion; }, [preferredRegion]);
  useEffect(() => { onlineRoomIdRef.current = onlineRoomId; }, [onlineRoomId]);
  useEffect(() => { onlinePlayerIndexRef.current = onlinePlayerIndex; }, [onlinePlayerIndex]);
  useEffect(() => { onlineGameTypeRef.current = activeGame; }, [activeGame]);

  const handlePingServer = useCallback(async () => {
    const ms = await measureServerLatencyMs();
    setServerLatencyMs(ms);
  }, []);

  const handleChangeRegion = useCallback((region: PreferredRegionId) => {
    setPreferredRegion(region);
    savePreferredRegion(region);
    const updated: UserProfile = {
      ...userProfileRef.current,
      preferredRegion: region,
    };
    setUserProfile(updated);
    try {
      localStorage.setItem('arcadeverse_profile', JSON.stringify(updated));
    } catch {
      // ignore storage errors
    }
    syncUserProfileToFirestore(updated, updated.authProvider || 'google', region).catch(() => {});
    syncPublicLeaderboardToFirestore(updated, resolveConcreteRegion(region)).catch(() => {});
    handlePingServer();
  }, [handlePingServer]);

  const handleSignOut = useCallback(async () => {
    try {
      localStorage.removeItem(PENDING_GMAIL_VERIFY_KEY);
    } catch {
      // ignore storage errors
    }
    setPendingGmailVerify(null);
    setOpenLoginInVerifyMode(false);
    setShowLoginModal(false);

    const current = userProfileRef.current;
    const resetName =
      current.isCreator || current.name === 'Ayan Gamer' ? 'CyberAce' : current.name;
    const signedOutProfile: UserProfile = {
      ...current,
      name: resetName,
      isLoggedIn: false,
      isVerifiedGmail: false,
      isKid: false,
      isCreator: false,
      role: 'player',
      email: undefined,
      avatarUrl: undefined,
      authProvider: undefined,
      pendingVerificationEmail: undefined,
      verificationExpiresAt: undefined,
      rankTitle: 'Challenger',
      avatar:
        current.avatar === '👑' || current.avatar === '🧒' ? '🎮' : current.avatar,
    };

    userProfileRef.current = signedOutProfile;
    handleUpdateProfile(signedOutProfile);

    // Return to lobby if currently inside a login-only game
    const currentGame = onlineGameTypeRef.current;
    if (currentGame === 'gamemaker' || currentGame === 'education' || currentGame === 'fighter3d') {
      setActiveGame(null);
    }

    showToast('Signed out!');

    await Promise.allSettled([
      signOutFirebase(),
      fetch('/api/auth/oauth/logout', { method: 'POST', credentials: 'same-origin' }),
    ]);
  }, []);

  useEffect(() => {
    handlePingServer();
  }, [handlePingServer]);

  // Restore Firebase Auth or 3P OAuth session state on mount
  useEffect(() => {
    const unsub = subscribeAuthState(fbUser => {
      if (fbUser && fbUser.emailVerified) {
        const current = userProfileRef.current;
        syncUserProfileToFirestore(current, 'google', preferredRegionRef.current).catch(() => {});
        syncPublicLeaderboardToFirestore(current, resolveConcreteRegion(preferredRegionRef.current)).catch(() => {});
      }
    });

    fetchJsonWithRateLimitWait('/api/auth/oauth/status', { cache: 'no-store' })
      .then(parsed => {
        const data = parsed.ok ? parsed.data : null;
        if (data?.connected && data.user && !userProfileRef.current.isLoggedIn) {
          const u = data.user;
          const nextProfile: UserProfile = {
            ...userProfileRef.current,
            isLoggedIn: true,
            name: u.username || userProfileRef.current.name,
            email: u.email || userProfileRef.current.email,
            avatar: u.avatarEmoji || userProfileRef.current.avatar,
            avatarUrl: u.avatarUrl,
            authProvider: u.provider,
            rankTitle: `${String(u.provider || 'OAuth').toUpperCase()} Challenger`,
          };
          handleUpdateProfile(nextProfile);
        }
      })
      .catch(() => {});

    return () => unsub();
  }, []);

  // Auto-handle clickable verification link from Gmail email (?verifyEmail=...&token=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verifyEmail = params.get('verifyEmail');
    const token = params.get('token');
    if (!verifyEmail || !token) return;

    const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
    window.history.replaceState({}, document.title, cleanUrl);

    fetchJsonWithRateLimitWait(
      `/api/auth/verify-link?email=${encodeURIComponent(verifyEmail)}&token=${encodeURIComponent(token)}`,
      { cache: 'no-store' },
      {
        onRateLimitWait: () => {
          showToast('Rate exceeded — waiting 5 seconds before retrying verification...');
        },
      }
    )
      .then(parsed => ({ ok: parsed.ok, data: parsed.data || { error: parsed.error } }))
      .then(({ ok, data }) => {
        if (ok && data.success) {
          try { localStorage.removeItem(PENDING_GMAIL_VERIFY_KEY); } catch { /* ignore */ }
          setPendingGmailVerify(null);
          if (data.user) {
            const u = data.user;
            const isCreator =
              u.email.toLowerCase() === 'symphony10.sw@gmail.com' ||
              u.email.toLowerCase() === 'ayan.vlog.official@gmail.com' ||
              (u.username && u.username.toLowerCase().includes('ayan'));
            const nextProfile: UserProfile = {
              ...userProfileRef.current,
              email: u.email,
              isLoggedIn: true,
              isVerifiedGmail: true,
              isKid: false,
              pendingVerificationEmail: undefined,
              verificationExpiresAt: undefined,
              role: isCreator ? 'creator' : 'player',
              rankTitle: isCreator ? 'CREATOR RANK #1' : 'Ranked Challenger',
              isCreator,
              name: isCreator ? 'Ayan Gamer' : (u.username || userProfileRef.current.name),
              avatar: isCreator ? '👑' : (u.avatar || userProfileRef.current.avatar),
              authProvider: 'gmail',
            };
            handleUpdateProfile(nextProfile);
            syncLeaderboard(nextProfile);
          }
          sound.playWin();
          showToast(`Gmail verified (${verifyEmail})! You are now signed in! 🎉`);
        } else if (data.expired || data.isKid) {
          try { localStorage.removeItem(PENDING_GMAIL_VERIFY_KEY); } catch { /* ignore */ }
          setPendingGmailVerify(null);
          const kidProfile: UserProfile = {
            ...userProfileRef.current,
            email: verifyEmail,
            isVerifiedGmail: false,
            isKid: true,
            pendingVerificationEmail: undefined,
            verificationExpiresAt: undefined,
            rankTitle: "You're a Kid!",
          };
          handleUpdateProfile(kidProfile);
          sound.playBlock();
          showToast('⏰ Verification Expired! Your Gmail Sign In link expired after 24 hours.');
        } else {
          showToast(data.error || 'Could not verify Gmail link.');
        }
      })
      .catch(() => {
        showToast('Could not reach server to verify Gmail link.');
      });
  }, []);

  // Automatically enforce the 24-hour Gmail verification deadline in real time
  useEffect(() => {
    if (!pendingGmailVerify) return;

    const checkExpiry = () => {
      const now = Date.now();
      setVerifyNowTick(now);
      if (now >= pendingGmailVerify.expiresAt) {
        const expiredEmail = pendingGmailVerify.email;
        try { localStorage.removeItem(PENDING_GMAIL_VERIFY_KEY); } catch { /* ignore */ }
        setPendingGmailVerify(null);
        fetch('/api/auth/mark-kid', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: expiredEmail }),
        }).catch(() => {});
        const kidProfile: UserProfile = {
          ...userProfileRef.current,
          email: expiredEmail,
          isVerifiedGmail: false,
          isKid: true,
          pendingVerificationEmail: undefined,
          verificationExpiresAt: undefined,
          rankTitle: "You're a Kid!",
          avatar: userProfileRef.current.isCreator ? '👑' : '🧒',
        };
        handleUpdateProfile(kidProfile);
        sound.playBlock();
        showToast('⏰ Verification Expired! Gmail sign-in was not completed within 24 hours.');
      }
    };

    checkExpiry();
    const interval = window.setInterval(checkExpiry, 1000);
    return () => window.clearInterval(interval);
  }, [pendingGmailVerify]);

  // Thematic Background Music auto-transition on game change
  useEffect(() => {
    music.play(activeGame || 'lobby');
  }, [activeGame]);

  // Trigger brief toast
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  // Socket setup
  useEffect(() => {
    socket.connect();

    const unbindStatus = socket.on('_status', (data: { connected: boolean }) => {
      setIsConnected(data.connected);
    });

    const unbindRoomJoined = socket.on('room_joined', (payload: any) => {
      myPlayerIdRef.current = payload.playerId || null;
      setOnlineRoomId(payload.roomId);
      setOnlinePlayerIndex(payload.playerIndex);
      setOnlinePlayers(payload.players || []);
      if (payload.gameType === 'tictactoe' && payload.state && Array.isArray(payload.state.board)) {
        setOnlineTTTState({ ...payload.state, board: [...payload.state.board] });
      } else {
        setOnlineTTTState(null);
      }
      setActiveGame(payload.gameType);
      setIsSearchingMatch(false);
      showToast(`Joined room: ${payload.roomId}`);
      sound.playWin();

      // Publish newly created room to global Firestore discovery if host has verified Firebase auth
      if (payload.playerIndex === 0) {
        const gt = payload.gameType as GameType;
        const maxP = gt === 'floorislava' || gt === 'chutesandladders' ? 4 : 2;
        publishGlobalRoom({
          roomId: payload.roomId,
          gameType: gt,
          region: payload.region || resolveConcreteRegion(preferredRegionRef.current),
          hostName: userProfileRef.current.name,
          hostAvatar: userProfileRef.current.avatar,
          playersCount: Math.max(1, (payload.players || []).length),
          maxPlayers: maxP,
        }).catch(() => {});
      }
    });

    const unbindMatchFound = socket.on('match_found', (payload: any) => {
      myPlayerIdRef.current = payload.playerId || null;
      setOnlineRoomId(payload.roomId);
      setOnlinePlayerIndex(payload.playerIndex);
      setOnlinePlayers(payload.players || []);
      if (payload.gameType === 'tictactoe' && payload.state && Array.isArray(payload.state.board)) {
        setOnlineTTTState({ ...payload.state, board: [...payload.state.board] });
      } else {
        setOnlineTTTState(null);
      }
      setActiveGame(payload.gameType);
      setIsSearchingMatch(false);
      showToast(`Match Found! Opponent joined arena.`);
      sound.playFightSound();

      if (payload.playerIndex === 0) {
        const gt = payload.gameType as GameType;
        const maxP = gt === 'floorislava' || gt === 'chutesandladders' ? 4 : 2;
        publishGlobalRoom({
          roomId: payload.roomId,
          gameType: gt,
          region: payload.region || resolveConcreteRegion(preferredRegionRef.current),
          hostName: userProfileRef.current.name,
          hostAvatar: userProfileRef.current.avatar,
          playersCount: Math.max(1, (payload.players || []).length),
          maxPlayers: maxP,
        }).catch(() => {});
      }
    });

    const unbindPlayerJoined = socket.on('player_joined', (payload: any) => {
      const nextPlayers: RoomPlayer[] = payload.players || [];
      setOnlinePlayers(nextPlayers);
      if (payload.state && Array.isArray(payload.state.board) && onlineGameTypeRef.current === 'tictactoe') {
        setOnlineTTTState({ ...payload.state, board: [...payload.state.board] });
      }
      if (myPlayerIdRef.current) {
        const me = nextPlayers.find(p => p.id === myPlayerIdRef.current);
        if (me) setOnlinePlayerIndex(me.playerIndex);
      }
      if (payload.newPlayer) {
        showToast(`${payload.newPlayer.name} has joined the arena!`);
        sound.playSpecial();
      }
      if (onlineRoomIdRef.current && onlinePlayerIndexRef.current === 0) {
        const gt = onlineGameTypeRef.current;
        const maxP = gt === 'floorislava' || gt === 'chutesandladders' ? 4 : 2;
        updateGlobalRoomCount(onlineRoomIdRef.current, Math.max(1, nextPlayers.length), maxP).catch(() => {});
      }
    });

    const unbindPlayerLeft = socket.on('player_left', (payload: any) => {
      showToast(`${payload.playerName || 'Opponent'} disconnected.`);
      sound.playBlock();
      if (Array.isArray(payload.players)) {
        const nextPlayers: RoomPlayer[] = payload.players;
        setOnlinePlayers(nextPlayers);
        if (myPlayerIdRef.current) {
          const me = nextPlayers.find(p => p.id === myPlayerIdRef.current);
          if (me) setOnlinePlayerIndex(me.playerIndex);
        }
        if (onlineRoomIdRef.current && onlinePlayerIndexRef.current === 0) {
          const gt = onlineGameTypeRef.current;
          const maxP = gt === 'floorislava' || gt === 'chutesandladders' ? 4 : 2;
          updateGlobalRoomCount(onlineRoomIdRef.current, Math.max(1, nextPlayers.length), maxP).catch(() => {});
        }
      } else {
        setOnlinePlayers(prev => prev.filter(p => p.id !== payload.playerId));
      }
    });

    const unbindError = socket.on('error', (payload: any) => {
      showToast(payload.message || 'Connection error');
      sound.playBlock();
      setIsSearchingMatch(false);
    });

    const unbindQueued = socket.on('queued', () => {
      setIsSearchingMatch(true);
    });

    const unbindCancelled = socket.on('matchmaking_cancelled', () => {
      setIsSearchingMatch(false);
    });

    return () => {
      unbindStatus();
      unbindRoomJoined();
      unbindMatchFound();
      unbindPlayerJoined();
      unbindPlayerLeft();
      unbindError();
      unbindQueued();
      unbindCancelled();
    };
  }, []);

  // Quick Match Handlers
  const handleStartQuickMatch = (game: GameType) => {
    setSearchingGameType(game);
    setIsSearchingMatch(true);
    socket.send('quick_match', {
      gameType: game,
      playerName: userProfile.name,
      avatar: userProfile.avatar,
      region: resolveConcreteRegion(preferredRegion),
    });
  };

  const handleCancelMatchmaking = () => {
    socket.send('cancel_matchmaking');
    setIsSearchingMatch(false);
  };

  // Create & Join Room Handlers
  const handleCreateRoom = (game: GameType) => {
    const randomCode = 'ROOM_' + Math.random().toString(36).substring(2, 6).toUpperCase();
    socket.send('join_or_create_room', {
      roomId: randomCode,
      gameType: game,
      playerName: userProfile.name,
      avatar: userProfile.avatar,
      region: resolveConcreteRegion(preferredRegion),
    });
  };

  const handleJoinRoom = (roomId: string) => {
    const cleanId = roomId.trim().toUpperCase();
    if (!cleanId) return;
    socket.send('join_or_create_room', {
      roomId: cleanId,
      playerName: userProfile.name,
      avatar: userProfile.avatar,
      region: resolveConcreteRegion(preferredRegion),
      joinOnly: true,
    });
  };

  const handleExitOnlineRoom = () => {
    if (onlineRoomId && onlinePlayerIndex === 0) {
      closeGlobalRoom(onlineRoomId).catch(() => {});
    }
    socket.send('leave_room');
    myPlayerIdRef.current = null;
    setOnlineRoomId(null);
    setOnlinePlayerIndex(0);
    setOnlinePlayers([]);
    setOnlineTTTState(null);
    setActiveGame(null);
    showToast('Left online room.');
  };

  // Leaderboard server sync
  const syncLeaderboard = async (profile: UserProfile) => {
    try {
      const totalWins = profile.stats.tttWins + profile.stats.fighterWins;
      const totalLosses = profile.stats.tttLosses + profile.stats.fighterLosses;
      const winRate = (totalWins + totalLosses) > 0 ? Math.round((totalWins / (totalWins + totalLosses)) * 100) : 0;
      const isCreator = profile.isCreator || profile.name === 'Ayan Gamer' || (profile.email && profile.email.toLowerCase() === 'symphony10.sw@gmail.com');
      const assignedTitle = isCreator ? 'CREATOR RANK #1' : (totalWins >= 25 ? 'Arcade Grandmaster' : totalWins >= 10 ? 'Battle Champion' : 'Rising Challenger');

      await fetch('/api/leaderboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: profile.name,
          avatar: profile.avatar,
          totalWins: isCreator ? Math.max(totalWins, 99) : totalWins,
          totalLosses,
          winRate: isCreator ? 99 : winRate,
          winStreak: profile.stats.winStreak,
          dailyStreak: profile.dailyStreak?.currentStreak || 1,
          favoriteGame: profile.stats.fighterWins >= profile.stats.tttWins ? 'Cyber Brawl' : 'Tic-Tac-Toe',
          title: assignedTitle,
          role: isCreator ? 'creator' : 'player',
          isCreator: isCreator,
        }),
      });
    } catch (e) {
      // Non-critical network sync
    }
  };

  // Claim Daily Streak Reward
  const handleClaimStreakReward = () => {
    const todayStr = new Date().toISOString().split('T')[0];
    const STREAK_COIN_REWARDS = [50, 100, 150, 200, 250, 350, 500];
    const currentStreak = userProfile.dailyStreak?.currentStreak || 1;
    const dayIdx = ((currentStreak - 1) % 7);
    const coinsWon = STREAK_COIN_REWARDS[dayIdx] || 100;
    
    const nextStreak = currentStreak + 1;
    const newBest = Math.max(nextStreak, userProfile.dailyStreak?.bestStreak || 1);
    const totalCoins = (userProfile.dailyStreak?.totalCoins || 0) + coinsWon;

    const updatedProfile: UserProfile = {
      ...userProfile,
      dailyStreak: {
        currentStreak: nextStreak,
        bestStreak: newBest,
        lastClaimDate: todayStr,
        claimedToday: true,
        totalCoins,
      },
    };
    handleUpdateProfile(updatedProfile);
    showToast(`Claimed +${coinsWon} Arcade Coins! Streak: ${nextStreak} Days 🔥`);
    syncLeaderboard(updatedProfile);
  };

  // Record Win/Loss Stats
  const handleUpdateStats = useCallback((type: 'ttt' | 'fighter', won: boolean, tie?: boolean) => {
    setUserProfile(prev => {
      const stats = { ...prev.stats };
      if (type === 'ttt') {
        if (won) {
          stats.tttWins++;
          stats.winStreak++;
        } else if (tie) {
          stats.tttDraws++;
        } else {
          stats.tttLosses++;
          stats.winStreak = 0;
        }
      } else if (type === 'fighter') {
        if (won) {
          stats.fighterWins++;
          stats.winStreak++;
        } else {
          stats.fighterLosses++;
          stats.winStreak = 0;
        }
      }
      const updated = { ...prev, stats };
      try {
        localStorage.setItem('arcadeverse_profile', JSON.stringify(updated));
        syncLeaderboard(updated);
      } catch (e) {
        console.warn(e);
      }
      return updated;
    });
  }, []);

  const handleResetStats = () => {
    const resetProfile = {
      ...userProfile,
      stats: {
        tttWins: 0,
        tttLosses: 0,
        tttDraws: 0,
        fighterWins: 0,
        fighterLosses: 0,
        winStreak: 0,
      },
    };
    handleUpdateProfile(resetProfile);
    showToast('Stats reset successfully.');
  };

  return (
    <div className="min-h-screen bg-[#07080f] text-slate-100 flex flex-col relative selection:bg-cyan-500 selection:text-slate-950 font-sans">
      
      {/* Background Cyber Ambient Lights */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-cyan-600/10 blur-[130px] rounded-full" />
        <div className="absolute bottom-1/4 right-1/4 w-[600px] h-[600px] bg-pink-600/10 blur-[150px] rounded-full" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#1e293b08_1px,transparent_1px),linear-gradient(to_bottom,#1e293b08_1px,transparent_1px)] bg-[size:32px_32px]" />
      </div>

      {/* Header */}
      <Header
        userProfile={userProfile}
        onUpdateProfile={handleUpdateProfile}
        activeGame={activeGame}
        onSelectGame={(game) => {
          if (onlineRoomId) {
            handleExitOnlineRoom();
          }
          setActiveGame(game);
        }}
        isConnected={isConnected}
        onOpenStats={() => setShowStatsModal(true)}
        onOpenLogin={() => {
          setOpenLoginInVerifyMode(false);
          setShowLoginModal(true);
        }}
        onSignOut={handleSignOut}
        onOpenDailyStreak={() => setShowDailyStreakModal(true)}
        onOpenLeaderboard={() => setShowLeaderboardModal(true)}
      />

      {/* Live 24-Hour Gmail Verification / Automatic Kid Banner */}
      {userProfile.isKid && !pendingGmailVerify && (
        <div className="relative z-20 w-full bg-gradient-to-r from-pink-950/90 via-slate-950/95 to-amber-950/90 border-b border-pink-500/50 px-4 py-2">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono text-rose-200 flex items-center gap-2">
              <span className="text-base">⏰</span>
              <span><strong>Verification Expired!</strong> Gmail sign-in wasn't completed within 24 hours.</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setOpenLoginInVerifyMode(false);
                setShowLoginModal(true);
              }}
              className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-rose-200 font-mono text-[11px] font-bold transition"
            >
              Send New Sign In
            </button>
          </div>
        </div>
      )}

      {pendingGmailVerify && pendingGmailVerify.expiresAt > verifyNowTick && (
        <div className="relative z-20 w-full bg-gradient-to-r from-amber-950/90 via-slate-950/95 to-cyan-950/90 border-b border-amber-500/50 px-4 py-2">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono text-amber-200 flex items-center gap-2">
              <span>📧</span>
              <span>
                Click <strong>Sign In</strong> sent to <strong>{pendingGmailVerify.email}</strong> on Gmail —{' '}
                <strong className="text-amber-300">
                  {(() => {
                    const s = Math.max(0, Math.floor((pendingGmailVerify.expiresAt - verifyNowTick) / 1000));
                    return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
                  })()}
                </strong>{' '}
                left before it says <strong>Verification Expired</strong>.
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                setOpenLoginInVerifyMode(true);
                setShowLoginModal(true);
              }}
              className="px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-mono text-[11px] font-bold transition"
            >
              Verify Gmail Now
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 px-4 sm:px-6 py-6 max-w-7xl mx-auto w-full flex flex-col justify-center">
        
        {/* View 1: Lobby */}
        {activeGame === null && (
          <Lobby
            userProfile={userProfile}
            onSelectGame={(game) => {
              setActiveGame(game);
              setOnlineRoomId(null);
            }}
            onStartQuickMatch={handleStartQuickMatch}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            isSearchingMatch={isSearchingMatch}
            onCancelMatchmaking={handleCancelMatchmaking}
            onOpenLogin={() => setShowLoginModal(true)}
            onOpenDailyStreak={() => setShowDailyStreakModal(true)}
            onOpenLeaderboard={() => setShowLeaderboardModal(true)}
            preferredRegion={preferredRegion}
            onChangeRegion={handleChangeRegion}
            serverLatencyMs={serverLatencyMs}
            onPingServer={handlePingServer}
          />
        )}

        {/* View 2: Tic-Tac-Toe Arena */}
        {activeGame === 'tictactoe' && (
          <TicTacToeGame
            userProfile={userProfile}
            onUpdateStats={handleUpdateStats}
            onlineRoomId={onlineRoomId}
            onlinePlayerIndex={onlinePlayerIndex}
            onlinePlayers={onlinePlayers}
            initialOnlineState={onlineTTTState}
            onExitOnline={handleExitOnlineRoom}
          />
        )}

        {/* View 3: Cyber Brawl Fighter Arena */}
        {activeGame === 'fighter' && (
          <FighterGame
            userProfile={userProfile}
            onUpdateStats={handleUpdateStats}
            onlineRoomId={onlineRoomId}
            onlinePlayerIndex={onlinePlayerIndex}
            onlinePlayers={onlinePlayers}
            onExitOnline={handleExitOnlineRoom}
          />
        )}

        {/* View 4: BrainQuest STEM Education App */}
        {activeGame === 'education' && (
          <EducationApp
            userProfile={userProfile}
            onBack={() => setActiveGame(null)}
          />
        )}

        {/* View 5: Cyber Clash 3D Simulator */}
        {activeGame === 'fighter3d' && (
          <Fighter3DGame
            userProfile={userProfile}
            onUpdateStats={handleUpdateStats}
            onExit={() => setActiveGame(null)}
          />
        )}

        {/* View 6: ArcadeMaker: Create a Game Studio */}
        {activeGame === 'gamemaker' && (
          <GameMakerStudio
            userProfile={userProfile}
            onBack={() => setActiveGame(null)}
          />
        )}

        {/* View 7: Floor is Lava (Kids 5+ Online - No Sign In Required) */}
        {activeGame === 'floorislava' && (
          <FloorIsLavaGame
            userProfile={userProfile}
            onExit={() => {
              if (onlineRoomId) {
                handleExitOnlineRoom();
              } else {
                setActiveGame(null);
              }
            }}
            onlineRoomId={onlineRoomId}
            onlinePlayerIndex={onlinePlayerIndex}
            onlinePlayers={onlinePlayers}
          />
        )}

        {/* View 8: Chutes and Ladders (Classic 1-100 Board Game) */}
        {activeGame === 'chutesandladders' && (
          <ChutesAndLaddersGame
            userProfile={userProfile}
            onExit={() => {
              if (onlineRoomId) {
                handleExitOnlineRoom();
              } else {
                setActiveGame(null);
              }
            }}
            onlineRoomId={onlineRoomId}
            onlinePlayerIndex={onlinePlayerIndex}
            onlinePlayers={onlinePlayers}
          />
        )}

      </main>

      {/* Central Login Modal for App and Lobby */}
      <LoginModal
        isOpen={showLoginModal}
        onClose={() => {
          setShowLoginModal(false);
          setOpenLoginInVerifyMode(false);
        }}
        userProfile={userProfile}
        preferredRegion={preferredRegion}
        onChangeRegion={handleChangeRegion}
        serverLatencyMs={serverLatencyMs}
        onPingServer={handlePingServer}
        initialVerifyMode={openLoginInVerifyMode}
        onSignOut={handleSignOut}
        onVerificationStarted={(pending) => {
          setPendingGmailVerify(pending);
        }}
        onMarkedAsKid={(expiredEmail) => {
          setPendingGmailVerify(null);
          const kidProfile: UserProfile = {
            ...userProfileRef.current,
            email: expiredEmail || userProfileRef.current.email,
            isVerifiedGmail: false,
            isKid: true,
            pendingVerificationEmail: undefined,
            verificationExpiresAt: undefined,
            rankTitle: "You're a Kid!",
            avatar: userProfileRef.current.isCreator ? '👑' : '🧒',
          };
          handleUpdateProfile(kidProfile);
          showToast('⏰ Verification Expired! Gmail sign-in was not completed within 24 hours.');
        }}
        onLoginSuccess={(email, username, isVerified, role, rankTitle, avatar, provider = 'google', avatarUrl, isKid = false) => {
          const isCreator = !isKid && (role === 'creator' || (username && username.toLowerCase().includes('ayan')) || email.toLowerCase() === 'symphony10.sw@gmail.com' || email.toLowerCase() === 'ayan.vlog.official@gmail.com');
          const assignedName = isCreator ? 'Ayan Gamer' : (username || userProfile.name);
          const assignedAvatar = isCreator ? '👑' : isKid ? '🧒' : (avatar || userProfile.avatar);

          try { localStorage.removeItem(PENDING_GMAIL_VERIFY_KEY); } catch { /* ignore */ }
          setPendingGmailVerify(null);
          
          const newProfile: UserProfile = {
            ...userProfile,
            email,
            isLoggedIn: true,
            isVerifiedGmail: isKid ? false : (isVerified ?? true),
            isKid: Boolean(isKid),
            pendingVerificationEmail: undefined,
            verificationExpiresAt: undefined,
            role: isCreator ? 'creator' : 'player',
            rankTitle: isCreator ? 'CREATOR RANK #1' : isKid ? "You're a Kid!" : (rankTitle || 'Ranked Challenger'),
            isCreator: isCreator,
            name: assignedName,
            avatar: assignedAvatar,
            avatarUrl: avatarUrl || userProfile.avatarUrl,
            authProvider: provider,
            preferredRegion,
            stats: isCreator ? {
              ...userProfile.stats,
              tttWins: Math.max(userProfile.stats.tttWins, 48),
              fighterWins: Math.max(userProfile.stats.fighterWins, 51),
              winStreak: Math.max(userProfile.stats.winStreak, 35),
            } : userProfile.stats,
            dailyStreak: isCreator ? {
              ...userProfile.dailyStreak,
              currentStreak: Math.max(userProfile.dailyStreak?.currentStreak || 1, 25),
              bestStreak: Math.max(userProfile.dailyStreak?.bestStreak || 1, 25),
              totalCoins: Math.max(userProfile.dailyStreak?.totalCoins || 0, 5000),
            } : userProfile.dailyStreak,
          };

          handleUpdateProfile(newProfile);
          syncLeaderboard(newProfile);
          if (!isKid) {
            syncUserProfileToFirestore(newProfile, provider, preferredRegion).catch(() => {});
            syncPublicLeaderboardToFirestore(newProfile, resolveConcreteRegion(preferredRegion)).catch(() => {});
          }
          setShowLoginModal(false);
          setOpenLoginInVerifyMode(false);
          
          if (isKid) {
            showToast(`🧒 You're a kid! Verify your Gmail anytime to remove the Kid badge.`);
            sound.playBlock();
          } else if (isCreator) {
            showToast(`👑 Welcome Creator Ayan Gamer! CREATOR RANK #1 Activated!`);
            sound.playWin();
          } else {
            const label = provider === 'github' ? 'GitHub' : provider === 'discord' ? 'Discord' : provider === 'google' ? 'Google' : 'Gmail';
            showToast(`Signed in with ${label} (${email})! All bonus games unlocked! 🎉`);
            sound.playWin();
          }
        }}
      />

      {/* Floating Notification Toast */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 animate-in slide-in-from-bottom-5 duration-200">
          <div className="px-4 py-2.5 rounded-xl bg-slate-900 border border-cyan-500/50 text-cyan-300 font-mono text-xs shadow-2xl shadow-cyan-500/20 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

      {/* Stats Modal */}
      {showStatsModal && (
        <StatsModal
          userProfile={userProfile}
          onClose={() => setShowStatsModal(false)}
          onResetStats={handleResetStats}
        />
      )}

      {/* Daily Streak Modal */}
      <DailyStreakModal
        isOpen={showDailyStreakModal}
        onClose={() => setShowDailyStreakModal(false)}
        userProfile={userProfile}
        onClaimReward={handleClaimStreakReward}
      />

      {/* Leaderboard Modal */}
      <LeaderboardModal
        isOpen={showLeaderboardModal}
        onClose={() => setShowLeaderboardModal(false)}
        userProfile={userProfile}
      />

      {/* Offline Connectivity Warning */}
      <OfflineIndicator />

      {/* Floating WhatsApp Contact Button */}
      <FloatingWhatsApp />

      {/* Community Comments Section */}
      <CommentsSection
        userProfile={userProfile}
        onOpenLogin={() => setShowLoginModal(true)}
        onShowToast={showToast}
      />

      {/* Contact Form (FormSubmit AJAX) */}
      <ContactForm onShowToast={showToast} />

      {/* Footer */}
      <footer className="relative z-10 border-t border-slate-900 bg-slate-950/60 py-4 text-center text-xs text-slate-500 font-mono">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            Ayan Games • Online Tic-Tac-Toe & 2D Fighting Arena <span className="ml-1 px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-400 font-bold border border-cyan-800/60">v.10.2.3</span>
          </span>
          <div className="text-[11px] text-slate-400">
            Creator: <strong className="text-amber-300">Ayan Vlog / Symphonyw10 / Ayan</strong> — Subscribe to his two channels!
          </div>
        </div>
      </footer>

    </div>
  );
}
