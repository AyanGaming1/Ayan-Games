import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  runTransaction,
  collection,
  query,
  where,
  limit,
  onSnapshot,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { GameType, UserProfile } from '../types';
import { ServerRegionId, PreferredRegionId } from './servers';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Validate connection to Firestore on startup
export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export function subscribeAuthState(cb: (user: FirebaseUser | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function signInWithGooglePopup(): Promise<FirebaseUser> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutFirebase(): Promise<void> {
  await firebaseSignOut(auth);
}

const sanitizeText = (value: string, fallback: string, maxLen: number): string => {
  const trimmed = (value || fallback).trim();
  return (trimmed || fallback).slice(0, maxLen);
};

const sanitizeRoomId = (roomId: string): string => {
  return roomId.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '').slice(0, 20);
};

const VALID_PROVIDERS = new Set(['google', 'github', 'discord', 'gmail']);
const VALID_REGIONS = new Set<ServerRegionId>(['eu-west3', 'us-east1', 'me-central1', 'ap-south1']);
const VALID_PREFERRED_REGIONS = new Set<PreferredRegionId>(['auto', 'eu-west3', 'us-east1', 'me-central1', 'ap-south1']);

const safeInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

const safeProvider = (provider: unknown): 'google' | 'github' | 'discord' | 'gmail' => {
  const p = String(provider || 'google');
  return VALID_PROVIDERS.has(p) ? (p as 'google' | 'github' | 'discord' | 'gmail') : 'google';
};

const safeServerRegion = (region: unknown): ServerRegionId => {
  const r = String(region || 'eu-west3') as ServerRegionId;
  return VALID_REGIONS.has(r) ? r : 'eu-west3';
};

const safePreferredRegion = (region: unknown): PreferredRegionId => {
  const r = String(region || 'auto') as PreferredRegionId;
  return VALID_PREFERRED_REGIONS.has(r) ? r : 'auto';
};

export interface GlobalRoomDoc {
  roomId: string;
  gameType: GameType;
  region: ServerRegionId;
  hostUid: string;
  hostName: string;
  hostAvatar: string;
  playersCount: number;
  maxPlayers: number;
  status: 'open' | 'full' | 'closed';
  isPublic: boolean;
  serverOrigin: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

function getSafeServerOrigin(): string {
  try {
    const u = new URL(window.location.origin);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return `${u.protocol}//${u.host}`.slice(0, 200);
    }
  } catch {
    // ignore
  }
  return 'https://localhost:3000';
}

export async function publishGlobalRoom(params: {
  roomId: string;
  gameType: GameType;
  region: ServerRegionId;
  hostName: string;
  hostAvatar: string;
  playersCount: number;
  maxPlayers: number;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const cleanRoomId = sanitizeRoomId(params.roomId);
  if (cleanRoomId.length < 3) return;
  if (!['tictactoe', 'fighter', 'floorislava', 'chutesandladders'].includes(params.gameType)) return;

  const docPath = `globalRooms/${cleanRoomId}`;
  const docRef = doc(db, 'globalRooms', cleanRoomId);
  const maxPlayers = safeInt(params.maxPlayers, 2, 4, 2);
  const playersCount = safeInt(params.playersCount, 1, maxPlayers, 1);
  const region = safeServerRegion(params.region);
  let opType: OperationType = OperationType.CREATE;

  try {
    await runTransaction(db, async tx => {
      const snap = await tx.get(docRef);
      if (!snap.exists()) {
        opType = OperationType.CREATE;
        tx.set(docRef, {
          roomId: cleanRoomId,
          gameType: params.gameType,
          region,
          hostUid: user.uid,
          hostName: sanitizeText(params.hostName, 'Player', 40),
          hostAvatar: sanitizeText(params.hostAvatar, '🎮', 16),
          playersCount,
          maxPlayers,
          status: 'open',
          isPublic: true,
          serverOrigin: getSafeServerOrigin(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const data = snap.data();
        if (data.hostUid === user.uid && data.status !== 'closed') {
          opType = OperationType.UPDATE;
          tx.update(docRef, {
            playersCount,
            status: playersCount >= safeInt(data.maxPlayers, 2, 4, maxPlayers) ? 'full' : 'open',
            region,
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  } catch (error) {
    handleFirestoreError(error, opType, docPath);
  }
}

export async function updateGlobalRoomCount(
  roomId: string,
  playersCount: number,
  maxPlayers: number,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const cleanRoomId = sanitizeRoomId(roomId);
  if (cleanRoomId.length < 3) return;

  const clampedMax = Math.min(4, Math.max(2, Math.round(maxPlayers)));
  const clampedCount = Math.min(clampedMax, Math.max(1, Math.round(playersCount)));
  const docPath = `globalRooms/${cleanRoomId}`;
  const docRef = doc(db, 'globalRooms', cleanRoomId);

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) return;
    const data = snap.data();
    if (data.status === 'closed') return;
    await updateDoc(docRef, {
      playersCount: clampedCount,
      status: clampedCount >= clampedMax ? 'full' : 'open',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    // Non-fatal if user isn't permitted or room was closed
    console.warn('Global room count sync skipped:', error);
  }
}

export async function closeGlobalRoom(roomId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const cleanRoomId = sanitizeRoomId(roomId);
  if (cleanRoomId.length < 3) return;

  const docPath = `globalRooms/${cleanRoomId}`;
  const docRef = doc(db, 'globalRooms', cleanRoomId);
  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) return;
    if (snap.data().hostUid === user.uid) {
      await deleteDoc(docRef);
    }
  } catch (error) {
    console.warn(`Global room cleanup skipped (${docPath}):`, error);
  }
}

export function subscribeGlobalOpenRooms(
  onRooms: (rooms: GlobalRoomDoc[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const path = 'globalRooms';
  const q = query(
    collection(db, path),
    where('isPublic', '==', true),
    where('status', '==', 'open'),
    limit(50),
  );

  return onSnapshot(
    q,
    snapshot => {
      const list: GlobalRoomDoc[] = [];
      snapshot.forEach(d => {
        const data = d.data() as GlobalRoomDoc;
        list.push(data);
      });
      // Sort newest first client-side (avoids requiring composite index for simple query)
      list.sort((a, b) => {
        const at = a.updatedAt && typeof a.updatedAt.toMillis === 'function' ? a.updatedAt.toMillis() : 0;
        const bt = b.updatedAt && typeof b.updatedAt.toMillis === 'function' ? b.updatedAt.toMillis() : 0;
        return bt - at;
      });
      onRooms(list);
    },
    error => {
      console.warn('Global room subscription error:', error);
      if (onError) onError(error);
    },
  );
}

export async function syncUserProfileToFirestore(
  profile: UserProfile,
  provider: 'google' | 'github' | 'discord' | 'gmail',
  preferredRegion: PreferredRegionId,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const uid = user.uid;
  const userRef = doc(db, 'users', uid);
  const path = `users/${uid}`;

  const totalWins = safeInt((profile.stats?.tttWins || 0) + (profile.stats?.fighterWins || 0), 0, 1000000, 0);
  const totalLosses = safeInt((profile.stats?.tttLosses || 0) + (profile.stats?.fighterLosses || 0), 0, 1000000, 0);
  const winStreak = safeInt(profile.stats?.winStreak, 0, 100000, 0);
  const dailyStreak = safeInt(profile.dailyStreak?.currentStreak, 1, 36500, 1);
  const totalCoins = safeInt(profile.dailyStreak?.totalCoins, 0, 100000000, 100);
  const cleanProvider = safeProvider(provider);
  const cleanRegion = safePreferredRegion(preferredRegion);
  const cleanName = sanitizeText(profile.name, 'Player', 40);
  const cleanAvatar = sanitizeText(profile.avatar, '🎮', 16);

  let opType: OperationType = OperationType.WRITE;

  try {
    // Ensure the Firebase Auth token (with email_verified claim) is freshly available
    await user.getIdToken(false);

    // Atomic read-then-create-or-update prevents concurrent auth/login calls from
    // firing two creates where the second becomes an update touching immutable createdAt.
    await runTransaction(db, async tx => {
      opType = OperationType.GET;
      const existing = await tx.get(userRef);
      if (!existing.exists()) {
        opType = OperationType.CREATE;
        tx.set(userRef, {
          uid,
          ...(user.email ? { email: user.email.slice(0, 120) } : {}),
          name: cleanName,
          avatar: cleanAvatar,
          provider: cleanProvider,
          preferredRegion: cleanRegion,
          totalWins,
          totalLosses,
          winStreak,
          dailyStreak,
          totalCoins,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        opType = OperationType.UPDATE;
        tx.update(userRef, {
          name: cleanName,
          avatar: cleanAvatar,
          provider: cleanProvider,
          preferredRegion: cleanRegion,
          totalWins,
          totalLosses,
          winStreak,
          dailyStreak,
          totalCoins,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, opType, path);
  }
}

export async function syncPublicLeaderboardToFirestore(
  profile: UserProfile,
  region: ServerRegionId,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const uid = user.uid;
  const ref = doc(db, 'publicLeaderboard', uid);
  const path = `publicLeaderboard/${uid}`;
  const totalWins = safeInt((profile.stats?.tttWins || 0) + (profile.stats?.fighterWins || 0), 0, 1000000, 0);
  const totalLosses = safeInt((profile.stats?.tttLosses || 0) + (profile.stats?.fighterLosses || 0), 0, 1000000, 0);
  const winStreak = safeInt(profile.stats?.winStreak, 0, 100000, 0);
  const dailyStreak = safeInt(profile.dailyStreak?.currentStreak, 1, 36500, 1);
  const cleanRegion = safeServerRegion(region);
  const favoriteGame =
    (profile.stats?.fighterWins || 0) >= (profile.stats?.tttWins || 0) ? 'Cyber Brawl' : 'Tic-Tac-Toe';

  try {
    await user.getIdToken(false);
    await setDoc(ref, {
      uid,
      name: sanitizeText(profile.name, 'Player', 40),
      avatar: sanitizeText(profile.avatar, '🎮', 16),
      region: cleanRegion,
      totalWins,
      totalLosses,
      winStreak,
      dailyStreak,
      favoriteGame,
      isPublic: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn(`Public leaderboard sync skipped (${path}):`, error);
  }
}

export type GameCommentTag =
  | 'general'
  | 'tictactoe'
  | 'fighter'
  | 'floorislava'
  | 'chutesandladders'
  | 'fighter3d'
  | 'education'
  | 'gamemaker';

export interface CommentDoc {
  id: string;
  authorUid: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  gameTag: GameCommentTag;
  isPublic: boolean;
  createdAt?: Timestamp | null;
}

const VALID_COMMENT_TAGS = new Set<GameCommentTag>([
  'general',
  'tictactoe',
  'fighter',
  'floorislava',
  'chutesandladders',
  'fighter3d',
  'education',
  'gamemaker',
]);

export function subscribeComments(
  onComments: (comments: CommentDoc[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const path = 'comments';
  const q = query(
    collection(db, path),
    where('isPublic', '==', true),
    limit(50),
  );

  return onSnapshot(
    q,
    snapshot => {
      const list: CommentDoc[] = [];
      snapshot.forEach(d => {
        list.push(d.data() as CommentDoc);
      });
      list.sort((a, b) => {
        const at = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
        const bt = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
        return bt - at;
      });
      onComments(list);
    },
    error => {
      console.warn('Comments subscription error:', error);
      if (onError) onError(error);
    },
  );
}

export async function postComment(params: {
  text: string;
  gameTag: GameCommentTag;
  authorName: string;
  authorAvatar: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Please sign in with Google first to post a comment.');
  }

  const trimmed = params.text.trim().slice(0, 500);
  if (!trimmed) {
    throw new Error('Please enter a comment before posting.');
  }

  const gameTag: GameCommentTag = VALID_COMMENT_TAGS.has(params.gameTag) ? params.gameTag : 'general';
  const commentId = `c_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const docPath = `comments/${commentId}`;
  const docRef = doc(db, 'comments', commentId);

  try {
    await setDoc(docRef, {
      id: commentId,
      authorUid: user.uid,
      authorName: sanitizeText(params.authorName, 'Player', 40),
      authorAvatar: sanitizeText(params.authorAvatar, '🎮', 16),
      text: trimmed,
      gameTag,
      isPublic: true,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function deleteComment(commentId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const cleanId = commentId.trim().replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (!cleanId) return;

  const docPath = `comments/${cleanId}`;
  const docRef = doc(db, 'comments', cleanId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

