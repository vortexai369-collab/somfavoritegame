import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { LeaderboardEntry, QuizMode, QuizRunSummary, UserProfile, UserRunRecord } from './types/game';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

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
  path: string | null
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
        auth.currentUser?.providerData?.map((provider) => ({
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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export function sanitizeNickname(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '도전자';
  return trimmed.slice(0, 24);
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const defaultNickname = sanitizeNickname(user.displayName || '네모 도전자');
    const initialProfile = {
      uid: user.uid,
      nickname: defaultNickname,
      bestSpeedScore: 0,
      bestTimeAttackScore: 0,
      bestSurvivalScore: 0,
      totalSolved: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, initialProfile);
    return {
      uid: user.uid,
      nickname: defaultNickname,
      bestSpeedScore: 0,
      bestTimeAttackScore: 0,
      bestSurvivalScore: 0,
      totalSolved: 0,
      createdAt: null,
      updatedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updatePlayerNickname(uid: string, rawNickname: string): Promise<string> {
  const nickname = sanitizeNickname(rawNickname);
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      nickname,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  // Sync nickname to any existing leaderboard entries owned by this user
  const modes: QuizMode[] = ['speed', 'timeAttack', 'survival'];
  for (const mode of modes) {
    const entryId = `${uid}_${mode}`;
    const entryRef = doc(db, 'leaderboard', entryId);
    try {
      const snap = await getDoc(entryRef);
      if (snap.exists()) {
        await updateDoc(entryRef, {
          nickname,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `leaderboard/${entryId}`);
    }
  }

  return nickname;
}

export async function saveQuizResult(
  user: User,
  profile: UserProfile,
  summary: QuizRunSummary
): Promise<{ isNewRecord: boolean; updatedProfile: UserProfile }> {
  const uid = user.uid;
  const ensuredProfile = await ensureUserProfile(user);
  const nickname = sanitizeNickname(profile.nickname || ensuredProfile.nickname);

  const clampedScore = Math.max(0, Math.min(100000, Math.round(summary.score)));
  const clampedSolved = Math.max(0, Math.min(1000, Math.round(summary.solvedCount)));
  const clampedAccuracy = Math.max(0, Math.min(100, Math.round(summary.accuracy)));
  const clampedElapsed = Math.max(0, Math.min(36000000, Math.round(summary.elapsedMs)));

  // 1. Save immutable run history record under /users/{uid}/runs/{runId}
  const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const runPath = `users/${uid}/runs/${runId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'runs', runId), {
      uid,
      mode: summary.mode,
      score: clampedScore,
      solvedCount: clampedSolved,
      accuracy: clampedAccuracy,
      elapsedMs: clampedElapsed,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, runPath);
  }

  // 2. Update user profile best scores and totalSolved
  const nextSpeed =
    summary.mode === 'speed'
      ? Math.max(ensuredProfile.bestSpeedScore, clampedScore)
      : ensuredProfile.bestSpeedScore;
  const nextTimeAttack =
    summary.mode === 'timeAttack'
      ? Math.max(ensuredProfile.bestTimeAttackScore, clampedScore)
      : ensuredProfile.bestTimeAttackScore;
  const nextSurvival =
    summary.mode === 'survival'
      ? Math.max(ensuredProfile.bestSurvivalScore, clampedScore)
      : ensuredProfile.bestSurvivalScore;
  const nextTotalSolved = Math.min(1000000, ensuredProfile.totalSolved + clampedSolved);

  try {
    await updateDoc(doc(db, 'users', uid), {
      nickname,
      bestSpeedScore: nextSpeed,
      bestTimeAttackScore: nextTimeAttack,
      bestSurvivalScore: nextSurvival,
      totalSolved: nextTotalSolved,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }

  // 3. Upsert deterministic leaderboard entry (/leaderboard/{uid}_{mode}) if personal best
  const entryId = `${uid}_${summary.mode}`;
  const entryPath = `leaderboard/${entryId}`;
  const entryRef = doc(db, 'leaderboard', entryId);
  let isNewRecord = false;

  try {
    const existingSnap = await getDoc(entryRef);
    if (!existingSnap.exists()) {
      await setDoc(entryRef, {
        uid,
        nickname,
        mode: summary.mode,
        score: clampedScore,
        solvedCount: clampedSolved,
        accuracy: clampedAccuracy,
        elapsedMs: clampedElapsed,
        isPublic: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      isNewRecord = true;
    } else {
      const existingData = existingSnap.data() as LeaderboardEntry;
      const beatsScore = clampedScore > existingData.score;
      const beatsTieBreak =
        clampedScore === existingData.score && clampedElapsed <= existingData.elapsedMs;

      if (beatsScore || beatsTieBreak) {
        await updateDoc(entryRef, {
          nickname,
          score: clampedScore,
          solvedCount: clampedSolved,
          accuracy: clampedAccuracy,
          elapsedMs: clampedElapsed,
          updatedAt: serverTimestamp(),
        });
        isNewRecord = true;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, entryPath);
  }

  return {
    isNewRecord,
    updatedProfile: {
      ...ensuredProfile,
      nickname,
      bestSpeedScore: nextSpeed,
      bestTimeAttackScore: nextTimeAttack,
      bestSurvivalScore: nextSurvival,
      totalSolved: nextTotalSolved,
    },
  };
}

function sortLeaderboard(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  return [...entries].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.elapsedMs - b.elapsedMs;
  });
}

export async function fetchLeaderboardOnce(): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard';
  try {
    const q = query(collection(db, path), where('isPublic', '==', true), limit(150));
    const snap = await getDocs(q);
    const items: LeaderboardEntry[] = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<LeaderboardEntry, 'id'>),
    }));
    return sortLeaderboard(items);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeLeaderboard(
  onData: (entries: LeaderboardEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'leaderboard';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const items: LeaderboardEntry[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<LeaderboardEntry, 'id'>),
      }));
      onData(sortLeaderboard(items));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function fetchUserRuns(uid: string): Promise<UserRunRecord[]> {
  const path = `users/${uid}/runs`;
  try {
    const q = query(collection(db, 'users', uid, 'runs'), where('uid', '==', uid), limit(50));
    const snap = await getDocs(q);
    const runs: UserRunRecord[] = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<UserRunRecord, 'id'>),
    }));
    return runs.sort((a, b) => {
      const secA = a.createdAt?.seconds ?? 0;
      const secB = b.createdAt?.seconds ?? 0;
      return secB - secA;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
