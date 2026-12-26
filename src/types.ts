export type GameType = 'tictactoe' | 'fighter' | 'education' | 'fighter3d' | 'gamemaker' | 'floorislava' | 'chutesandladders';

export type GameMode = 'online_match' | 'online_room' | 'vs_ai' | 'local_2p';

export interface DailyStreakInfo {
  currentStreak: number;
  bestStreak: number;
  lastClaimDate: string; // YYYY-MM-DD
  claimedToday: boolean;
  totalCoins: number;
}

export interface LeaderboardEntry {
  rank: number;
  id: string;
  name: string;
  avatar: string;
  totalWins: number;
  totalLosses: number;
  winRate: number;
  winStreak: number;
  dailyStreak: number;
  favoriteGame: string;
  title: string;
  isCurrentUser?: boolean;
}

export interface UserProfile {
  name: string;
  avatar: string;
  email?: string;
  isLoggedIn?: boolean;
  isVerifiedGmail?: boolean;
  isKid?: boolean;
  pendingVerificationEmail?: string;
  verificationExpiresAt?: number;
  role?: 'creator' | 'player';
  rankTitle?: string;
  isCreator?: boolean;
  avatarUrl?: string;
  authProvider?: 'google' | 'github' | 'discord' | 'gmail';
  preferredRegion?: string;
  stats: {
    tttWins: number;
    tttLosses: number;
    tttDraws: number;
    fighterWins: number;
    fighterLosses: number;
    winStreak: number;
  };
  dailyStreak: DailyStreakInfo;
}

// Tic Tac Toe types
export type BoardCell = 'X' | 'O' | null;

export interface TTTState {
  board: BoardCell[];
  turn: 'X' | 'O';
  winner: 'X' | 'O' | 'tie' | null;
  winningLine: number[] | null;
  scores: {
    X: number;
    O: number;
    ties: number;
  };
  round: number;
  version?: number;
  lastMoveIndex?: number | null;
}

export type AIDifficulty = 'easy' | 'medium' | 'hard';

// Fighter types
export interface CharacterInfo {
  id: string;
  name: string;
  title: string;
  description: string;
  color: string;
  accentColor: string;
  avatar: string;
  speed: number;
  power: number;
  defense: number;
  specialName: string;
  superName: string;
  specialIcon: string;
  superIcon: string;
}

export interface Projectile {
  id: string;
  ownerId: number; // 0 or 1
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  color: string;
  trailColor: string;
  duration: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  decay: number;
}

export interface HitEffect {
  x: number;
  y: number;
  text?: string;
  color: string;
  scale: number;
  alpha: number;
}

export interface FighterEntity {
  id: number; // 0 for P1, 1 for P2
  charId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  facing: 'left' | 'right';
  hp: number;
  maxHp: number;
  meter: number; // 0 to 100
  maxMeter: number;
  isGrounded: boolean;
  isCrouching: boolean;
  isBlocking: boolean;
  isAttacking: boolean;
  attackType: 'light' | 'heavy' | 'special' | 'super' | null;
  attackTimer: number;
  hitStun: number;
  comboCount: number;
  roundsWon: number;
}

export interface FighterInputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  lightAttack: boolean;
  heavyAttack: boolean;
  special: boolean;
  superAttack: boolean;
  block: boolean;
}

// Room & Socket Types
export interface RoomPlayer {
  id: string;
  name: string;
  avatar: string;
  character?: string;
  ready: boolean;
  playerIndex: number;
  isBot?: boolean;
}

export interface ChatMessage {
  senderName: string;
  senderAvatar: string;
  text: string;
  type?: 'text' | 'taunt' | 'system';
  timestamp: number;
}

// Floor is Lava Types (Ages 5+)
export interface LavaCharacter {
  id: string;
  name: string;
  avatar: string;
  color: string;
  quote: string;
  voiceCue: string;
}

export interface LavaPlatform {
  id: string;
  name: string;
  icon: string;
  xPercent: number; // 0 to 100% horizontal
  yPercent: number; // 0 to 100% vertical from bottom
  widthPercent: number;
  type: 'couch' | 'cushion' | 'table' | 'chair' | 'rock' | 'balloon';
  hasCookie?: boolean;
}

export interface LavaOnlinePlayer {
  id: string;
  name: string;
  avatar: string;
  color: string;
  platformId: string;
  isSafe: boolean;
  score: number;
  emote?: string;
}

// Chutes and Ladders Types
export interface ChutesPlayer {
  id: string;
  name: string;
  avatar: string;
  color: string;
  position: number; // 1 to 100
  isBot?: boolean;
  wins?: number;
}

export interface ChutesTransition {
  from: number;
  to: number;
  type: 'ladder' | 'chute';
  title: string;
  desc: string;
}

