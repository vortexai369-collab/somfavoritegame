import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { LogIn, LogOut, Volume2, VolumeX } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PracticeView } from './components/PracticeView';
import { QuizView } from './components/QuizView';
import { RankingView } from './components/RankingView';
import { RulesView } from './components/RulesView';
import {
  auth,
  ensureUserProfile,
  fetchLeaderboardOnce,
  signInWithGoogle,
  signOutUser,
  subscribeLeaderboard,
} from './firebase';
import type { ActiveTab, LeaderboardEntry, QuizMode, UserProfile } from './types/game';
import { soundEngine } from './utils/sound';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'practice', label: '연습 모드' },
  { id: 'quiz', label: '퀴즈 모드' },
  { id: 'ranking', label: '랭킹' },
  { id: 'rules', label: '규칙' },
];

function NemoSegiApp() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('practice');
  const [rankingFocusMode, setRankingFocusMode] = useState<QuizMode>('speed');

  // Auth & Profile
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authBusy, setAuthBusy] = useState<boolean>(false);

  // Leaderboard state
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState<boolean>(true);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);

  // Sound state
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          const loaded = await ensureUserProfile(nextUser);
          setProfile(loaded);
        } catch (err) {
          console.error('Failed to ensure user profile:', err);
        }
      } else {
        setProfile(null);
      }
    });
    return () => unsub();
  }, []);

  const refreshLeaderboard = useCallback(async () => {
    setLeaderboardLoading(true);
    setLeaderboardError(null);
    try {
      const items = await fetchLeaderboardOnce();
      setLeaderboard(items);
    } catch {
      setLeaderboardError('랭킹 데이터를 불러오지 못했습니다.');
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  // Attach real-time onSnapshot only when auth is ready and user is signed in;
  // for guest browsing, fetch public leaderboard via one-time query.
  useEffect(() => {
    if (!authReady) return;

    if (user) {
      setLeaderboardLoading(true);
      setLeaderboardError(null);
      const unsub = subscribeLeaderboard(
        (items) => {
          setLeaderboard(items);
          setLeaderboardLoading(false);
        },
        () => {
          setLeaderboardError('실시간 랭킹 연결에 실패했습니다.');
          setLeaderboardLoading(false);
        }
      );
      return () => unsub();
    }

    void refreshLeaderboard();
  }, [authReady, user, refreshLeaderboard]);

  const handleSignIn = useCallback(async (): Promise<User | null> => {
    setAuthBusy(true);
    try {
      const signedIn = await signInWithGoogle();
      const loaded = await ensureUserProfile(signedIn);
      setProfile(loaded);
      return signedIn;
    } catch (err) {
      console.error('Google sign-in failed:', err);
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutUser();
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoToRanking = (mode: QuizMode) => {
    setRankingFocusMode(mode);
    setActiveTab('ranking');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0E1117] text-[#F1F5F9]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-[#0E1117]/95 backdrop-blur-sm border-b border-slate-800/90">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('practice')}
            className="text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 hover:text-amber-400 transition-colors"
          >
            네모 세기
          </button>

          {/* Zone 2: 4 clean single-line navigation links */}
          <nav
            aria-label="주요 메뉴"
            className="flex items-center gap-5 sm:gap-7 overflow-x-auto"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'text-amber-400 border-amber-400'
                      : 'text-slate-400 border-transparent hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            {user ? (
              <button
                type="button"
                disabled={authBusy}
                onClick={handleSignOut}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <span className="max-w-[96px] truncate">
                  {profile?.nickname || user.displayName || '내 계정'}
                </span>
                <LogOut className="w-3.5 h-3.5 text-slate-400" />
              </button>
            ) : (
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleSignIn()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                로그인
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-5 sm:px-8 py-8">
        {activeTab === 'practice' && <PracticeView />}

        {activeTab === 'quiz' && (
          <QuizView
            user={user}
            profile={profile}
            onSignIn={handleSignIn}
            onProfileUpdated={setProfile}
            onGoToRanking={handleGoToRanking}
          />
        )}

        {activeTab === 'ranking' && (
          <RankingView
            entries={leaderboard}
            loading={leaderboardLoading}
            error={leaderboardError}
            initialMode={rankingFocusMode}
            user={user}
            profile={profile}
            onSignIn={handleSignIn}
            onRefresh={() => void refreshLeaderboard()}
            onProfileUpdated={setProfile}
          />
        )}

        {activeTab === 'rules' && <RulesView onNavigate={setActiveTab} />}
      </main>

      {/* Quiet Footer with Real Utility Controls */}
      <footer className="border-t border-slate-800/80 mt-12">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>네모 세기 · 타깃 넘버 직사각형 논리 퍼즐</span>
          <button
            type="button"
            onClick={() => setMuted(soundEngine.toggleMute())}
            className="inline-flex items-center gap-1.5 text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            {muted ? '효과음 꺼짐' : '효과음 켜짐'}
          </button>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <NemoSegiApp />
    </ErrorBoundary>
  );
}
