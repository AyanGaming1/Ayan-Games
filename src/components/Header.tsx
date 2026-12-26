import React, { useState, useEffect } from 'react';
import { 
  Volume2, VolumeX, User, Gamepad2, Swords, Grid3X3, 
  Radio, Trophy, LogIn, LogOut, Edit3, Check, Mail, ShieldCheck,
  Flame, Music, Sparkles
} from 'lucide-react';
import { UserProfile, GameType } from '../types';
import { sound } from '../services/audio';
import { music } from '../services/music';
import { LoginModal } from './LoginModal';

interface HeaderProps {
  userProfile: UserProfile;
  onUpdateProfile: (profile: UserProfile) => void;
  activeGame: GameType | null;
  onSelectGame: (game: GameType | null) => void;
  isConnected: boolean;
  onOpenStats: () => void;
  onOpenLogin?: () => void;
  onSignOut?: () => Promise<void> | void;
  onOpenDailyStreak: () => void;
  onOpenLeaderboard: () => void;
}

const AVATAR_OPTIONS = ['🎮', '⚡', '🔥', '🥷', '🤖', '👾', '👑', '💀', '🦾', '🚀', '🦊', '🐉'];

export const Header: React.FC<HeaderProps> = ({
  userProfile,
  onUpdateProfile,
  activeGame,
  onSelectGame,
  isConnected,
  onOpenStats,
  onOpenLogin,
  onSignOut,
  onOpenDailyStreak,
  onOpenLeaderboard,
}) => {
  const [isMuted, setIsMuted] = useState(!sound.enabled);
  const [isMusicMuted, setIsMusicMuted] = useState(!music.enabled);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [editName, setEditName] = useState(userProfile.name);
  const [editAvatar, setEditAvatar] = useState(userProfile.avatar);

  // Sync edit fields when profile updates
  useEffect(() => {
    setEditName(userProfile.name);
    setEditAvatar(userProfile.avatar);
  }, [userProfile.name, userProfile.avatar]);

  const toggleSound = () => {
    const isNowEnabled = sound.toggleMute();
    setIsMuted(!isNowEnabled);
    if (isNowEnabled) {
      sound.playMove();
    }
  };

  const toggleMusicBgm = () => {
    const isNowEnabled = music.toggleMusic();
    setIsMusicMuted(!isNowEnabled);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    onUpdateProfile({
      ...userProfile,
      name: editName.trim(),
      avatar: editAvatar,
    });
    sound.playMove();
    setShowProfileModal(false);
  };

  const handleLoginSuccess = (
    email: string,
    username?: string,
    isVerified?: boolean,
    role?: 'creator' | 'player',
    rankTitle?: string,
    avatar?: string,
    _provider?: 'google' | 'github' | 'discord' | 'gmail',
    _avatarUrl?: string,
    isKid?: boolean
  ) => {
    const isCreator = !isKid && (role === 'creator' || (username && username.toLowerCase().includes('ayan')) || email.toLowerCase() === 'symphony10.sw@gmail.com' || email.toLowerCase() === 'ayan.vlog.official@gmail.com');
    onUpdateProfile({
      ...userProfile,
      email,
      isLoggedIn: true,
      isVerifiedGmail: isKid ? false : (isVerified ?? true),
      isKid: Boolean(isKid),
      role: isCreator ? 'creator' : 'player',
      rankTitle: isCreator ? 'CREATOR RANK #1' : isKid ? "You're a Kid!" : (rankTitle || 'Ranked Challenger'),
      isCreator: isCreator,
      avatar: isCreator ? '👑' : isKid ? '🧒' : (avatar || userProfile.avatar),
      name: isCreator ? 'Ayan Gamer' : (username || userProfile.name),
    });
  };

  const handleLogout = () => {
    sound.playButton();
    setShowProfileModal(false);
    if (onSignOut) {
      onSignOut();
      return;
    }
    onUpdateProfile({
      ...userProfile,
      name: userProfile.isCreator || userProfile.name === 'Ayan Gamer' ? 'CyberAce' : userProfile.name,
      avatar: userProfile.avatar === '👑' || userProfile.avatar === '🧒' ? '🎮' : userProfile.avatar,
      isLoggedIn: false,
      isVerifiedGmail: false,
      isKid: false,
      isCreator: false,
      role: 'player',
      email: undefined,
      avatarUrl: undefined,
      authProvider: undefined,
      rankTitle: 'Challenger',
    });
  };

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-cyan-500/20 bg-slate-950/85 backdrop-blur-md px-3 py-2.5 sm:px-6 sm:py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 sm:gap-4">
          
          {/* Logo / Brand */}
          <div 
            onClick={() => { sound.playButton(); onSelectGame(null); }}
            className="flex items-center gap-2.5 cursor-pointer group select-none shrink-0"
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-cyan-500 via-indigo-600 to-fuchsia-600 p-[2px] shadow-lg shadow-cyan-500/20 group-hover:scale-105 transition-transform">
              <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
                <Gamepad2 className="w-5 h-5 text-cyan-400 group-hover:rotate-6 transition-transform" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="font-arcade text-xs sm:text-base tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-300 to-fuchsia-400">
                  AYAN <span className="text-pink-500">GAMES</span>
                </span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-pink-950/70 border border-pink-500/40 text-pink-300">
                  v.10.2.3
                </span>
                <span className="hidden md:inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-cyan-950/70 border border-cyan-500/30 text-cyan-300">
                  <Radio className={`w-2 h-2 ${isConnected ? 'text-emerald-400 animate-pulse' : 'text-amber-400'}`} />
                  {isConnected ? 'LIVE NET' : 'OFFLINE'}
                </span>
              </div>
              <p className="text-[10px] font-mono text-slate-400 hidden lg:block">
                Online Multiplayer & AI Arena
              </p>
            </div>
          </div>

          {/* Quick Nav switcher */}
          <div className="hidden sm:flex items-center gap-1.5 sm:gap-2">
            <button
              onClick={() => { sound.playButton(); onSelectGame(null); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold tracking-wide transition-all ${
                activeGame === null
                  ? 'bg-slate-800 text-cyan-400 border border-cyan-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900/60'
              }`}
            >
              Lobby
            </button>
            <button
              onClick={() => { sound.playButton(); onSelectGame('tictactoe'); }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold tracking-wide transition-all ${
                activeGame === 'tictactoe'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm shadow-cyan-500/20'
                  : 'text-slate-400 hover:text-cyan-300 hover:bg-cyan-950/30'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5 text-cyan-400" />
              <span>Tic-Tac-Toe</span>
            </button>
            <button
              onClick={() => { sound.playButton(); onSelectGame('fighter'); }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold tracking-wide transition-all ${
                activeGame === 'fighter'
                  ? 'bg-pink-500/20 text-pink-300 border border-pink-500/40 shadow-sm shadow-pink-500/20'
                  : 'text-slate-400 hover:text-pink-300 hover:bg-pink-950/30'
              }`}
            >
              <Swords className="w-3.5 h-3.5 text-pink-400" />
              <span>Cyber Brawl</span>
            </button>

            {/* Unlocked Game Tabs when Logged In */}
            {userProfile.isLoggedIn && (
              <>
                <button
                  onClick={() => { sound.playButton(); onSelectGame('education'); }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold tracking-wide transition-all ${
                    activeGame === 'education'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm shadow-emerald-500/20'
                      : 'text-slate-400 hover:text-emerald-300 hover:bg-emerald-950/30'
                  }`}
                >
                  <span>🎓 BrainQuest</span>
                </button>
                <button
                  onClick={() => { sound.playButton(); onSelectGame('fighter3d'); }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold tracking-wide transition-all ${
                    activeGame === 'fighter3d'
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm shadow-cyan-500/20'
                      : 'text-slate-400 hover:text-cyan-300 hover:bg-cyan-950/30'
                  }`}
                >
                  <span>🧊 3D Clash</span>
                </button>
              </>
            )}
          </div>

          {/* User Controls: Create Game + Username + Login + Audio */}
          <div className="flex items-center gap-1.5 sm:gap-2">

            {/* Create a Game Button */}
            <button
              onClick={() => {
                sound.playButton();
                if (userProfile.isLoggedIn) {
                  onSelectGame('gamemaker');
                } else if (onOpenLogin) {
                  onOpenLogin();
                } else {
                  setShowLoginModal(true);
                }
              }}
              title={userProfile.isLoggedIn ? 'Open ArcadeMaker Studio' : 'Sign in to unlock Game Creator studio'}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold font-mono tracking-wider transition-all shadow-md active:scale-95 ${
                activeGame === 'gamemaker'
                  ? 'bg-purple-500 text-white shadow-purple-500/30'
                  : 'bg-gradient-to-r from-purple-600 via-pink-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white shadow-purple-500/20'
              }`}
            >
              <span>✨</span>
              <span className="hidden sm:inline">Create a Game</span>
              {!userProfile.isLoggedIn && <span className="text-[10px] opacity-80">🔒</span>}
            </button>
            
            {/* Daily Streak Button */}
            <button
              onClick={() => { sound.playButton(); onOpenDailyStreak(); }}
              title="Daily Streak Rewards Calendar"
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all shadow-sm active:scale-95 ${
                !userProfile.dailyStreak?.claimedToday
                  ? 'bg-gradient-to-r from-amber-500/20 to-orange-500/20 border-amber-500/60 text-amber-300 animate-pulse'
                  : 'bg-slate-900/80 border-slate-700/80 hover:border-amber-500/50 text-amber-400'
              }`}
            >
              <Flame className={`w-3.5 h-3.5 fill-current ${!userProfile.dailyStreak?.claimedToday ? 'text-amber-400 animate-bounce' : 'text-amber-500'}`} />
              <span>{userProfile.dailyStreak?.currentStreak || 1}d</span>
              {!userProfile.dailyStreak?.claimedToday && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
              )}
            </button>

            {/* Leaderboard Button */}
            <button
              onClick={() => { sound.playButton(); onOpenLeaderboard(); }}
              title="Arcade Champions Leaderboard"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700/80 hover:border-amber-400/60 text-amber-300 text-xs font-bold transition-all active:scale-95"
            >
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Ranks</span>
            </button>

            {/* Music BGM Toggle */}
            <button
              onClick={toggleMusicBgm}
              title={isMusicMuted ? 'Turn Music BGM ON' : 'Turn Music BGM OFF'}
              className="p-2 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-slate-300 transition-colors"
            >
              {isMusicMuted ? (
                <Music className="w-4 h-4 text-slate-600 opacity-60" />
              ) : (
                <Music className="w-4 h-4 text-pink-400 animate-pulse" />
              )}
            </button>

            {/* Audio Toggle */}
            <button
              onClick={toggleSound}
              title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
              className="p-2 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-slate-300 transition-colors"
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-slate-500" /> : <Volume2 className="w-4 h-4 text-cyan-400" />}
            </button>

            {/* Stats Button */}
            <button
              onClick={() => { sound.playButton(); onOpenStats(); }}
              title="Player Stats & Trophies"
              className="hidden md:flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-950/30 hover:bg-amber-900/40 border border-amber-500/30 text-amber-300 text-xs font-medium transition-colors"
            >
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              <span>{userProfile.stats.tttWins + userProfile.stats.fighterWins} W</span>
            </button>

            {/* USERNAME BUTTON ON TOP (Always visible; clicking opens page/modal to change username) */}
            <button
              onClick={() => { sound.playButton(); setShowProfileModal(true); }}
              title={
                userProfile.isLoggedIn && (userProfile.isCreator || userProfile.name === 'Ayan Gamer')
                  ? 'Arcade Creator Rank #1'
                  : 'Click to change your username & avatar'
              }
              className={`flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 rounded-xl text-xs text-white transition-all shadow-sm active:scale-95 group ${
                userProfile.isLoggedIn && (userProfile.isCreator || userProfile.name === 'Ayan Gamer')
                  ? 'bg-gradient-to-r from-amber-950/90 via-slate-900/90 to-purple-950/90 border-2 border-amber-400 shadow-md shadow-amber-500/20'
                  : 'bg-slate-900/90 hover:bg-slate-800/90 border border-slate-700/80 hover:border-cyan-400'
              }`}
            >
              <span className="text-base select-none shrink-0">{userProfile.avatar}</span>
              <div className="text-left flex flex-col justify-center">
                <div className="flex items-center gap-1">
                  <span className={`font-bold max-w-[90px] sm:max-w-[130px] truncate transition-colors ${
                    userProfile.isLoggedIn && (userProfile.isCreator || userProfile.name === 'Ayan Gamer')
                      ? 'text-amber-300 font-arcade text-[10px]'
                      : 'text-slate-100 group-hover:text-cyan-300'
                  }`}>
                    {userProfile.name}
                  </span>
                  {userProfile.isLoggedIn && (userProfile.isCreator || userProfile.name === 'Ayan Gamer') ? (
                    <span className="text-[10px]" title="Arcade Creator">👑</span>
                  ) : (
                    <Edit3 className="w-3 h-3 text-slate-400 group-hover:text-cyan-400 opacity-60 group-hover:opacity-100 transition-opacity" />
                  )}
                </div>
                <span className={`text-[9px] font-mono leading-none hidden sm:block ${
                  userProfile.isLoggedIn && (userProfile.isCreator || userProfile.name === 'Ayan Gamer')
                    ? 'text-amber-400 font-bold'
                    : userProfile.isKid
                    ? 'text-rose-400 font-bold'
                    : 'text-cyan-400/80'
                }`}>
                  {userProfile.isLoggedIn && (userProfile.isCreator || userProfile.name === 'Ayan Gamer')
                    ? 'CREATOR RANK #1'
                    : userProfile.isKid
                    ? 'Verification Expired'
                    : 'Change Name'}
                </span>
              </div>
            </button>

            {/* LOGIN / SIGN IN BUTTON ON TOP */}
            {userProfile.isLoggedIn ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleLogout}
                  title={userProfile.isKid ? `Verification Expired (${userProfile.email || 'Unverified Gmail'}). Click to sign out.` : `Signed in as ${userProfile.email || userProfile.name}. Click to sign out.`}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-rose-950/70 border border-rose-500/40 hover:border-rose-400 text-rose-300 hover:text-rose-200 text-xs font-bold transition-all active:scale-95"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-400" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  sound.playButton();
                  if (onOpenLogin) {
                    onOpenLogin();
                  } else {
                    setShowLoginModal(true);
                  }
                }}
                title="Log in with your Gmail account"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold text-xs uppercase tracking-wider shadow-md shadow-cyan-500/20 transition active:scale-95"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Log In</span>
              </button>
            )}

          </div>
        </div>
      </header>

      {/* CHANGE USERNAME & AVATAR MODAL (Opens when clicking on username on top) */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-cyan-500/50 rounded-3xl p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-cyan-950 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
                  <Edit3 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-arcade text-sm text-white">CHANGE USERNAME</h3>
                  <p className="text-xs text-slate-400 font-mono">Customize your public gamer identity</p>
                </div>
              </div>
              <button
                onClick={() => setShowProfileModal(false)}
                className="text-slate-400 hover:text-white text-lg font-mono"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-mono font-medium text-slate-300 mb-1.5 uppercase tracking-wider">
                  New Username / Gamer Tag
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                    <input
                      type="text"
                      maxLength={16}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 text-white font-medium outline-none transition"
                      placeholder="Enter your gamer tag..."
                      required
                    />
                  </div>
                  {userProfile.isLoggedIn && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileModal(false);
                        handleLogout();
                      }}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs uppercase tracking-wider shadow-md shadow-rose-900/40 transition active:scale-95 whitespace-nowrap"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-slate-500 font-mono mt-1">
                  Visible to opponents in live online rooms and leaderboard.
                </p>
              </div>

              <div>
                <label className="block text-xs font-mono font-medium text-slate-300 mb-2 uppercase tracking-wider">
                  Choose Avatar Emoji
                </label>
                <div className="grid grid-cols-6 gap-2">
                  {AVATAR_OPTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => { sound.playButton(); setEditAvatar(emoji); }}
                      className={`h-11 rounded-xl text-xl flex items-center justify-center border transition-all ${
                        editAvatar === emoji
                          ? 'bg-cyan-500/20 border-cyan-400 scale-105 shadow-md shadow-cyan-500/30'
                          : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>

              {/* Account Link notice */}
              {!userProfile.isLoggedIn ? (
                <div className="p-3 rounded-xl bg-cyan-950/30 border border-cyan-500/30 flex items-center justify-between gap-2 text-xs">
                  <div className="text-slate-300">
                    <span className="font-bold text-cyan-300 block">Not logged in yet?</span>
                    <span className="text-[11px] text-slate-400">Save your wins to your Gmail account.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileModal(false);
                      if (onOpenLogin) {
                        onOpenLogin();
                      } else {
                        setShowLoginModal(true);
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition whitespace-nowrap"
                  >
                    Log In Now
                  </button>
                </div>
              ) : userProfile.isKid ? (
                <div className="p-2.5 rounded-xl bg-pink-950/40 border border-pink-500/50 text-xs text-pink-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-base shrink-0">⏰</span>
                    <span><strong>Verification Expired!</strong> Gmail sign-in wasn't completed within 24 hours.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileModal(false);
                      if (onOpenLogin) {
                        onOpenLogin();
                      } else {
                        setShowLoginModal(true);
                      }
                    }}
                    className="px-2 py-1 rounded text-[10px] font-mono font-bold bg-pink-500/20 hover:bg-pink-500/30 text-pink-200 border border-pink-500/40 whitespace-nowrap"
                  >
                    Verify Gmail
                  </button>
                </div>
              ) : (
                <div className="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-500/40 text-xs text-emerald-300 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Verified Google Account: <strong>{userProfile.email}</strong></span>
                  </div>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    REAL GMAIL ✓
                  </span>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowProfileModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 shadow-lg shadow-cyan-500/25 transition active:scale-95"
                >
                  Save Username
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LOGIN MODAL (Opens when clicking Log In button on top) */}
      <LoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
        userProfile={userProfile}
        onSignOut={handleLogout}
        onLoginSuccess={handleLoginSuccess}
      />
    </>
  );
};
