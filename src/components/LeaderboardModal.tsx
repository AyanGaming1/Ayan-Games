import React, { useState, useEffect } from 'react';
import { 
  Trophy, Medal, Flame, Star, Sparkles, RefreshCw, X, 
  Swords, Grid3X3, GraduationCap, Crown, User, Shield
} from 'lucide-react';
import { LeaderboardEntry, UserProfile } from '../types';
import { sound } from '../services/audio';
import { fetchJsonWithRateLimitWait } from '../lib/http';

interface LeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  isOpen,
  onClose,
  userProfile,
}) => {
  const [filterGame, setFilterGame] = useState<string>('all');
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Fetch leaderboard data from server
  const fetchLeaderboard = async () => {
    setIsLoading(true);
    try {
      const parsed = await fetchJsonWithRateLimitWait('/api/leaderboard');
      if (parsed.ok && parsed.data) {
        const data = parsed.data;
        let list: LeaderboardEntry[] = data.leaderboard || [];

        // Check if current user is in the list; if not or if user has stats, update or merge
        const userTotalWins = userProfile.stats.tttWins + userProfile.stats.fighterWins;
        const userTotalLosses = userProfile.stats.tttLosses + userProfile.stats.fighterLosses;
        const userWinRate = (userTotalWins + userTotalLosses) > 0 
          ? Math.round((userTotalWins / (userTotalWins + userTotalLosses)) * 100) 
          : 0;

        const isCreatorUser = userProfile.isCreator || userProfile.name === 'Ayan Gamer' || (userProfile.email && userProfile.email.toLowerCase() === 'symphony10.sw@gmail.com');

        const exists = list.some(p => p.name.toLowerCase() === userProfile.name.toLowerCase() || (isCreatorUser && p.name.toLowerCase() === 'ayan gamer'));
        if (!exists) {
          list.push({
            rank: isCreatorUser ? 1 : list.length + 1,
            id: 'current_user',
            name: isCreatorUser ? 'Ayan Gamer' : userProfile.name,
            avatar: isCreatorUser ? '👑' : userProfile.avatar,
            totalWins: isCreatorUser ? Math.max(userTotalWins, 99) : userTotalWins,
            totalLosses: isCreatorUser ? 1 : userTotalLosses,
            winRate: isCreatorUser ? 99 : userWinRate,
            winStreak: isCreatorUser ? Math.max(userProfile.stats.winStreak || 0, 35) : (userProfile.stats.winStreak || 0),
            dailyStreak: userProfile.dailyStreak?.currentStreak || 1,
            favoriteGame: 'Cyber Clash 3D',
            title: isCreatorUser ? 'CREATOR RANK #1' : (userTotalWins >= 20 ? 'Battle Champion' : 'Rising Challenger'),
            isCurrentUser: true,
          });
        }

        // If creator, ensure their entry is tagged as creator and title is CREATOR RANK #1
        list = list.map(item => {
          const isUserMatch = !!(item.name.toLowerCase() === userProfile.name.toLowerCase() || (isCreatorUser && item.name.toLowerCase() === 'ayan gamer'));
          if (isCreatorUser && (item.name.toLowerCase() === 'ayan gamer' || isUserMatch)) {
            return {
              ...item,
              name: 'Ayan Gamer',
              avatar: '👑',
              title: 'CREATOR RANK #1',
              isCurrentUser: isUserMatch,
            };
          }
          return {
            ...item,
            isCurrentUser: isUserMatch,
          };
        });

        list.sort((a, b) => {
          if (a.title === 'CREATOR RANK #1') return -1;
          if (b.title === 'CREATOR RANK #1') return 1;
          return b.totalWins - a.totalWins;
        });

        list = list.map((item, idx) => ({
          ...item,
          rank: idx + 1,
        }));

        setLeaderboard(list);
      }
    } catch (e) {
      console.warn('Failed to load leaderboard', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchLeaderboard();
    }
  }, [isOpen, userProfile.name, userProfile.stats]);

  if (!isOpen) return null;

  // Filter list
  const filteredList = leaderboard.filter(entry => {
    if (filterGame === 'all') return true;
    if (filterGame === 'fighter' && (entry.favoriteGame.includes('Brawl') || entry.favoriteGame.includes('3D'))) return true;
    if (filterGame === 'tictactoe' && entry.favoriteGame.includes('Tic-Tac-Toe')) return true;
    if (filterGame === 'floorislava' && entry.favoriteGame.includes('Lava')) return true;
    if (filterGame === 'chutesandladders' && entry.favoriteGame.includes('Chutes')) return true;
    if (filterGame === 'education' && entry.favoriteGame.includes('BrainQuest')) return true;
    return true;
  });

  const top3 = filteredList.slice(0, 3);
  const currentUserEntry = leaderboard.find(p => p.isCurrentUser);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in select-none">
      <div className="w-full max-w-4xl bg-slate-900 border-2 border-cyan-500/50 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl shadow-cyan-500/20 max-h-[92vh] flex flex-col">
        
        {/* Header Bar */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400 via-orange-500 to-yellow-500 p-[2px] shadow-lg shadow-amber-500/30">
              <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center text-amber-300">
                <Trophy className="w-7 h-7 animate-bounce text-amber-300" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-arcade text-lg sm:text-xl text-white">GLOBAL LEADERBOARD</h3>
                <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-mono text-[10px] font-bold border border-cyan-500/40">
                  LIVE RANKINGS
                </span>
              </div>
              <p className="text-xs text-slate-400 font-sans">
                Top Ayan Games champions ranked by battle victories & daily streaks
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => { sound.playButton(); fetchLeaderboard(); }}
              title="Refresh Leaderboard"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
            </button>
            <button
              onClick={() => { sound.playButton(); onClose(); }}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 shrink-0 no-scrollbar text-xs font-mono">
          {[
            { id: 'all', label: '🏆 All Games' },
            { id: 'fighter', label: '⚔️ Cyber Brawl & 3D' },
            { id: 'tictactoe', label: '⭕ Tic-Tac-Toe' },
            { id: 'floorislava', label: '🌋 Floor is Lava' },
            { id: 'chutesandladders', label: '🪜 Chutes & Ladders' },
            { id: 'education', label: '🎓 BrainQuest' },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => { sound.playButton(); setFilterGame(tab.id); }}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all ${
                filterGame === tab.id
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/30'
                  : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto space-y-6 pr-1">
          
          {/* Top 3 Podium Showcase */}
          {top3.length >= 3 && (
            <div className="grid grid-cols-3 gap-2 sm:gap-4 pt-2">
              
              {/* 2nd Place */}
              <div className="p-3 sm:p-4 rounded-3xl bg-slate-950/80 border-2 border-slate-400/50 flex flex-col items-center justify-end text-center space-y-2 order-1 mt-4">
                <span className="text-2xl sm:text-3xl">🥈</span>
                <div className="w-12 h-12 rounded-2xl bg-slate-800 ring-2 ring-slate-400 flex items-center justify-center text-2xl shadow">
                  {top3[1].avatar}
                </div>
                <div>
                  <div className="font-arcade text-xs text-white truncate max-w-[90px] sm:max-w-[140px]">
                    {top3[1].name}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono font-bold">
                    {top3[1].totalWins} Wins ({top3[1].winRate}%)
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-slate-800 text-[9px] font-mono text-slate-300">
                  🔥 {top3[1].dailyStreak}d Streak
                </span>
              </div>

              {/* 1st Place - Champion */}
              <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-b from-amber-950/90 to-slate-950 border-2 border-amber-400 flex flex-col items-center justify-end text-center space-y-2 order-2 shadow-xl shadow-amber-500/20 scale-105 z-10">
                <div className="relative">
                  <Crown className="w-8 h-8 text-amber-300 animate-bounce mx-auto" />
                  <div className="w-14 h-14 rounded-2xl bg-amber-500/20 ring-4 ring-amber-400 flex items-center justify-center text-3xl shadow-lg mt-1">
                    {top3[0].avatar}
                  </div>
                </div>
                <div>
                  <div className="font-arcade text-xs sm:text-sm text-amber-300 font-bold truncate max-w-[100px] sm:max-w-[150px]">
                    {top3[0].name}
                  </div>
                  <div className="text-[11px] text-amber-200 font-mono font-bold">
                    {top3[0].totalWins} Wins ({top3[0].winRate}%)
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/30 text-[10px] font-mono text-amber-300 font-bold border border-amber-400/50">
                  🔥 {top3[0].dailyStreak}d Streak • 🥇 Rank 1
                </span>
              </div>

              {/* 3rd Place */}
              <div className="p-3 sm:p-4 rounded-3xl bg-slate-950/80 border-2 border-amber-700/50 flex flex-col items-center justify-end text-center space-y-2 order-3 mt-6">
                <span className="text-2xl sm:text-3xl">🥉</span>
                <div className="w-12 h-12 rounded-2xl bg-slate-800 ring-2 ring-amber-700 flex items-center justify-center text-2xl shadow">
                  {top3[2].avatar}
                </div>
                <div>
                  <div className="font-arcade text-xs text-white truncate max-w-[90px] sm:max-w-[140px]">
                    {top3[2].name}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono font-bold">
                    {top3[2].totalWins} Wins ({top3[2].winRate}%)
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-slate-800 text-[9px] font-mono text-slate-300">
                  🔥 {top3[2].dailyStreak}d Streak
                </span>
              </div>

            </div>
          )}

          {/* Leaderboard Table */}
          <div className="rounded-2xl border border-slate-800 overflow-hidden bg-slate-950/80">
            <div className="grid grid-cols-12 p-3 bg-slate-900/90 text-[11px] font-mono font-bold text-slate-400 border-b border-slate-800">
              <span className="col-span-2 text-center">RANK</span>
              <span className="col-span-5">CHAMPION</span>
              <span className="col-span-2 text-center">WIN RATE</span>
              <span className="col-span-3 text-right pr-2">WINS / STREAK</span>
            </div>

            <div className="divide-y divide-slate-800/80 text-xs font-sans">
              {filteredList.map(entry => (
                <div
                  key={entry.id}
                  className={`grid grid-cols-12 items-center p-3 transition-colors ${
                    entry.isCurrentUser
                      ? 'bg-cyan-950/50 border-l-4 border-cyan-400'
                      : 'hover:bg-slate-900/50'
                  }`}
                >
                  {/* Rank */}
                  <div className="col-span-2 flex items-center justify-center">
                    {entry.rank === 1 ? (
                      <span className="w-7 h-7 rounded-full bg-amber-400 text-slate-950 font-arcade text-xs font-bold flex items-center justify-center shadow">
                        1
                      </span>
                    ) : entry.rank === 2 ? (
                      <span className="w-7 h-7 rounded-full bg-slate-300 text-slate-950 font-arcade text-xs font-bold flex items-center justify-center shadow">
                        2
                      </span>
                    ) : entry.rank === 3 ? (
                      <span className="w-7 h-7 rounded-full bg-amber-700 text-white font-arcade text-xs font-bold flex items-center justify-center shadow">
                        3
                      </span>
                    ) : (
                      <span className="font-mono text-slate-400 font-bold">
                        #{entry.rank}
                      </span>
                    )}
                  </div>

                  {/* Name & Avatar */}
                  <div className="col-span-5 flex items-center gap-2.5 truncate">
                    <span className="text-xl shrink-0">{entry.avatar}</span>
                    <div className="truncate">
                      <div className="font-bold text-white flex items-center gap-1.5 truncate">
                        <span className="truncate">{entry.name}</span>
                        {entry.title.includes('CREATOR') && (
                          <span className="px-1.5 py-0.2 rounded bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 text-[9px] font-mono font-bold shadow-sm">
                            CREATOR 👑
                          </span>
                        )}
                        {entry.isCurrentUser && (
                          <span className="px-1.5 py-0.2 rounded bg-cyan-500 text-slate-950 text-[9px] font-mono font-bold">
                            YOU
                          </span>
                        )}
                      </div>
                      <div className={`text-[10px] font-mono truncate ${entry.title.includes('CREATOR') ? 'text-amber-400 font-bold' : 'text-cyan-400/90'}`}>
                        {entry.title} • {entry.favoriteGame}
                      </div>
                    </div>
                  </div>

                  {/* Win Rate */}
                  <div className="col-span-2 text-center font-mono font-bold text-slate-200">
                    {entry.winRate}%
                  </div>

                  {/* Total Wins & Streaks */}
                  <div className="col-span-3 text-right pr-2">
                    <div className="font-arcade text-xs text-amber-300">
                      {entry.totalWins} W
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono flex items-center justify-end gap-1">
                      <span>🔥 {entry.dailyStreak}d</span>
                      <span>•</span>
                      <span>⚡ {entry.winStreak} streak</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>

        {/* Pinned Current User Standing Bar */}
        {currentUserEntry && (
          <div className={`p-3.5 rounded-2xl flex items-center justify-between shrink-0 shadow-lg ${
            currentUserEntry.title.includes('CREATOR')
              ? 'bg-gradient-to-r from-amber-950 via-slate-900 to-purple-950 border-2 border-amber-400 shadow-amber-500/20'
              : 'bg-gradient-to-r from-cyan-950 via-slate-900 to-indigo-950 border border-cyan-500/50'
          }`}>
            <div className="flex items-center gap-3">
              <div className={`w-9 h-9 rounded-xl font-arcade text-xs font-bold flex items-center justify-center ${
                currentUserEntry.title.includes('CREATOR')
                  ? 'bg-gradient-to-br from-amber-400 to-yellow-500 text-slate-950 shadow-md ring-2 ring-amber-300'
                  : 'bg-cyan-500 text-slate-950'
              }`}>
                {currentUserEntry.title.includes('CREATOR') ? '👑 1' : `#${currentUserEntry.rank}`}
              </div>
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <span className={currentUserEntry.title.includes('CREATOR') ? 'text-amber-300 font-arcade' : ''}>
                    {currentUserEntry.title.includes('CREATOR') ? '👑 YOUR RANK: CREATOR RANK #1 (Ayan Gamer)' : `Your Rank: #${currentUserEntry.rank} in Ayan Games`}
                  </span>
                </div>
                <div className="text-[10px] text-slate-300 font-mono">
                  {currentUserEntry.totalWins} Wins • {currentUserEntry.winRate}% Win Rate • 🔥 {currentUserEntry.dailyStreak} Day Streak • {currentUserEntry.title}
                </div>
              </div>
            </div>

            <div className="text-right">
              <span className={`px-3 py-1 rounded-xl font-mono text-xs font-bold ${
                currentUserEntry.title.includes('CREATOR')
                  ? 'bg-amber-500/30 text-amber-300 border border-amber-400 animate-pulse'
                  : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
              }`}>
                {currentUserEntry.title.includes('CREATOR') ? 'OFFICIAL CREATOR 👑' : 'Active Ranked Player'}
              </span>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
