import React from 'react';
import { Trophy, Award, Zap, Shield, RotateCcw, X, Flame } from 'lucide-react';
import { UserProfile } from '../types';
import { sound } from '../services/audio';

interface StatsModalProps {
  userProfile: UserProfile;
  onClose: () => void;
  onResetStats: () => void;
}

export const StatsModal: React.FC<StatsModalProps> = ({
  userProfile,
  onClose,
  onResetStats,
}) => {
  const { stats } = userProfile;
  const totalWins = stats.tttWins + stats.fighterWins;
  const totalLosses = stats.tttLosses + stats.fighterLosses;
  const totalMatches = totalWins + totalLosses;
  const winRate = totalMatches > 0 ? Math.round((totalWins / totalMatches) * 100) : 0;

  const achievements = [
    {
      title: 'First Blood',
      desc: 'Win your first battle in any game',
      unlocked: totalWins >= 1,
      icon: '⚔️',
    },
    {
      title: 'Neon Grandmaster',
      desc: 'Reach 5 wins in Tic-Tac-Toe',
      unlocked: stats.tttWins >= 5,
      icon: '🧠',
    },
    {
      title: 'Cyber Gladiator',
      desc: 'Reach 5 K.O. victories in Cyber Brawl',
      unlocked: stats.fighterWins >= 5,
      icon: '🥊',
    },
    {
      title: 'On Fire Streak',
      desc: 'Achieve a win streak of 3 or higher',
      unlocked: stats.winStreak >= 3,
      icon: '🔥',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in">
      <div className="w-full max-w-lg bg-slate-900 border border-amber-500/40 rounded-3xl p-6 shadow-2xl space-y-6">
        
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-6 h-6 text-amber-400" />
            <h3 className="font-arcade text-base text-white">ARCADE HALL OF FAME</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Profile Summary Card */}
        <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-950 border border-slate-800">
          <div className="text-4xl select-none">{userProfile.avatar}</div>
          <div>
            <h4 className="font-bold text-white text-base">{userProfile.name}</h4>
            <p className="text-xs text-slate-400">
              Total Record: <strong className="text-emerald-400">{totalWins}W</strong> - <strong className="text-rose-400">{totalLosses}L</strong> ({winRate}% Win Rate)
            </p>
          </div>
          <div className="ml-auto text-right">
            <span className="text-[10px] font-mono text-slate-500 block uppercase">Streak</span>
            <span className="font-bold text-amber-400 text-sm flex items-center gap-1 justify-end">
              <Flame className="w-4 h-4 fill-current" /> {stats.winStreak}
            </span>
          </div>
        </div>

        {/* Detailed Breakdown */}
        <div className="grid grid-cols-2 gap-3 text-xs font-mono">
          <div className="p-3 rounded-xl bg-cyan-950/20 border border-cyan-500/20 space-y-1">
            <span className="text-cyan-400 font-bold block text-sm">Tic-Tac-Toe</span>
            <div className="flex justify-between text-slate-300">
              <span>Wins:</span>
              <strong className="text-white">{stats.tttWins}</strong>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>Losses:</span>
              <strong className="text-white">{stats.tttLosses}</strong>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>Draws:</span>
              <strong className="text-white">{stats.tttDraws}</strong>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-pink-950/20 border border-pink-500/20 space-y-1">
            <span className="text-pink-400 font-bold block text-sm">Cyber Brawl</span>
            <div className="flex justify-between text-slate-300">
              <span>Victories:</span>
              <strong className="text-white">{stats.fighterWins}</strong>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>Defeats:</span>
              <strong className="text-white">{stats.fighterLosses}</strong>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>Total K.O.s:</span>
              <strong className="text-white">{stats.fighterWins * 2}</strong>
            </div>
          </div>
        </div>

        {/* Badges / Achievements */}
        <div>
          <h4 className="text-xs font-mono uppercase text-slate-400 mb-2.5">
            Badges & Trophies
          </h4>
          <div className="grid grid-cols-2 gap-2">
            {achievements.map((ach, idx) => (
              <div
                key={idx}
                className={`p-2.5 rounded-xl border flex items-center gap-2.5 transition ${
                  ach.unlocked
                    ? 'bg-amber-950/20 border-amber-500/40 text-amber-200'
                    : 'bg-slate-950/50 border-slate-800/80 opacity-40 text-slate-500'
                }`}
              >
                <span className="text-2xl">{ach.icon}</span>
                <div className="min-w-0">
                  <h5 className="font-bold text-xs truncate">{ach.title}</h5>
                  <p className="text-[10px] text-slate-400 truncate">{ach.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between pt-2">
          <button
            onClick={() => {
              if (confirm('Are you sure you want to reset your career stats?')) {
                sound.playButton();
                onResetStats();
              }
            }}
            className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1 font-mono transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Stats
          </button>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs transition"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
};
