import React from 'react';
import { Flame, Star, Trophy, CheckCircle2, Calendar, Sparkles, Clock, X, Shield, Award } from 'lucide-react';
import confetti from 'canvas-confetti';
import { UserProfile } from '../types';
import { sound } from '../services/audio';

interface DailyStreakModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile;
  onClaimReward: () => void;
}

const STREAK_DAYS = [
  { day: 1, coins: 50, title: 'New Challenger', icon: '🎮' },
  { day: 2, coins: 100, title: 'Double Strike', icon: '⚡' },
  { day: 3, coins: 150, title: 'Flame Power', icon: '🔥' },
  { day: 4, coins: 200, title: 'Arcade Veteran', icon: '⚔️' },
  { day: 5, coins: 250, title: '3D Warrior', icon: '🧊' },
  { day: 6, coins: 350, title: 'Streak Master', icon: '👑' },
  { day: 7, coins: 500, title: 'LEGEND TROPHY', icon: '🏆' },
];

export const DailyStreakModal: React.FC<DailyStreakModalProps> = ({
  isOpen,
  onClose,
  userProfile,
  onClaimReward,
}) => {
  if (!isOpen) return null;

  const streak = userProfile.dailyStreak || {
    currentStreak: 1,
    bestStreak: 1,
    lastClaimDate: '',
    claimedToday: false,
    totalCoins: 100,
  };

  const currentStreakDay = ((streak.currentStreak - 1) % 7) + 1;
  const isClaimedToday = streak.claimedToday;

  const handleClaim = () => {
    if (isClaimedToday) return;
    sound.playStreakClaim();
    confetti({
      particleCount: 140,
      spread: 90,
      origin: { y: 0.6 },
      colors: ['#f59e0b', '#ef4444', '#ec4899', '#38bdf8', '#10b981'],
    });
    onClaimReward();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in select-none">
      <div className="w-full max-w-xl bg-slate-900 border-2 border-amber-500/60 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl shadow-amber-500/20 max-h-[92vh] overflow-y-auto">
        
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 p-[2px] shadow-lg shadow-amber-500/30">
              <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center text-amber-400">
                <Flame className="w-7 h-7 animate-pulse text-amber-400" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-arcade text-lg sm:text-xl text-white">DAILY STREAK</h3>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono text-[10px] font-bold border border-amber-500/40">
                  REWARDS
                </span>
              </div>
              <p className="text-xs text-slate-400 font-sans">
                Play every day to build your streak and earn free Star Coins!
              </p>
            </div>
          </div>
          <button
            onClick={() => { sound.playButton(); onClose(); }}
            className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Big Streak Flame Showcase */}
        <div className="relative overflow-hidden p-6 rounded-3xl bg-gradient-to-r from-amber-950/70 via-orange-950/60 to-slate-950 border border-amber-500/40 text-center space-y-3">
          <div className="flex items-center justify-center gap-3">
            <span className="text-5xl animate-bounce">🔥</span>
            <div>
              <div className="font-arcade text-3xl sm:text-4xl text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-orange-400 to-yellow-200">
                {streak.currentStreak} DAY STREAK!
              </div>
              <div className="flex items-center justify-center gap-3 text-xs font-mono text-slate-300 mt-1">
                <span>Personal Best: <strong>{streak.bestStreak} Days</strong></span>
                <span>•</span>
                <span className="text-amber-300 flex items-center gap-1 font-bold">
                  <Star className="w-3.5 h-3.5 fill-amber-300" />
                  {streak.totalCoins} Coins
                </span>
              </div>
            </div>
          </div>

          <div className="pt-1 text-xs text-amber-200/90 font-medium">
            {isClaimedToday ? (
              <span className="inline-flex items-center gap-1 text-emerald-400 font-bold bg-emerald-950/80 px-3 py-1 rounded-full border border-emerald-500/40">
                <CheckCircle2 className="w-3.5 h-3.5" />
                You claimed Day {currentStreakDay} reward today! Come back tomorrow for Day {((currentStreakDay % 7) + 1)}!
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-300 font-bold bg-amber-950/80 px-3 py-1 rounded-full border border-amber-500/40 animate-pulse">
                <Sparkles className="w-3.5 h-3.5" />
                Day {currentStreakDay} reward is ready to claim right now!
              </span>
            )}
          </div>
        </div>

        {/* 7-Day Reward Trail Calendar */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-mono text-slate-400">
            <span className="font-bold text-slate-200">7-DAY STREAK CALENDAR</span>
            <span>Cycle resets after Day 7</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {STREAK_DAYS.slice(0, 4).map(item => {
              const isPast = item.day < currentStreakDay;
              const isCurrent = item.day === currentStreakDay;
              const isFuture = item.day > currentStreakDay;

              return (
                <div
                  key={item.day}
                  className={`p-3 rounded-2xl border text-center space-y-1 transition-all ${
                    isCurrent 
                      ? 'bg-amber-950/90 border-amber-400 ring-2 ring-amber-400/80 shadow-lg shadow-amber-500/20 scale-102' 
                      : isPast 
                      ? 'bg-slate-900/60 border-emerald-500/40 text-slate-400' 
                      : 'bg-slate-950/70 border-slate-800 text-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="font-bold">DAY {item.day}</span>
                    {isPast && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                    {isCurrent && isClaimedToday && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                    {isCurrent && !isClaimedToday && <span className="text-[9px] bg-amber-400 text-slate-950 font-bold px-1 rounded animate-pulse">TODAY</span>}
                  </div>
                  <div className="text-2xl pt-0.5">{item.icon}</div>
                  <div className="text-xs font-bold text-amber-300 font-mono">+{item.coins} ⭐</div>
                  <div className="text-[9px] truncate text-slate-300 font-sans">{item.title}</div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            {STREAK_DAYS.slice(4).map(item => {
              const isPast = item.day < currentStreakDay;
              const isCurrent = item.day === currentStreakDay;
              const isLegend = item.day === 7;

              return (
                <div
                  key={item.day}
                  className={`p-3.5 rounded-2xl border text-center space-y-1 transition-all ${
                    isLegend && isCurrent
                      ? 'bg-gradient-to-br from-amber-950 via-purple-950 to-slate-900 border-amber-400 ring-2 ring-amber-300 shadow-xl shadow-amber-500/30 scale-105'
                      : isCurrent 
                      ? 'bg-amber-950/90 border-amber-400 ring-2 ring-amber-400/80 shadow-lg shadow-amber-500/20 scale-102' 
                      : isPast 
                      ? 'bg-slate-900/60 border-emerald-500/40 text-slate-400' 
                      : 'bg-slate-950/70 border-slate-800 text-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="font-bold">{isLegend ? '🏆 FINALE: DAY 7' : `DAY ${item.day}`}</span>
                    {isPast && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                    {isCurrent && isClaimedToday && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                  </div>
                  <div className="text-3xl pt-0.5">{item.icon}</div>
                  <div className="text-sm font-bold text-amber-300 font-mono">+{item.coins} ⭐</div>
                  <div className="text-[10px] font-bold text-yellow-200 truncate">{item.title}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Claim Action Button */}
        <div className="pt-2">
          {isClaimedToday ? (
            <button
              disabled
              className="w-full py-4 rounded-2xl bg-slate-800 border border-slate-700 text-slate-400 font-arcade text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-not-allowed"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              Claimed for Today • Next Reward Unlocks Tomorrow!
            </button>
          ) : (
            <button
              onClick={handleClaim}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-400 via-orange-500 to-yellow-400 hover:from-amber-300 text-slate-950 font-arcade text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 shadow-xl shadow-amber-500/30 transition active:scale-95"
            >
              <Sparkles className="w-4 h-4 fill-current animate-spin" />
              Claim Day {currentStreakDay} Reward (+{STREAK_DAYS[currentStreakDay - 1].coins} Coins)
            </button>
          )}
        </div>

      </div>
    </div>
  );
};
