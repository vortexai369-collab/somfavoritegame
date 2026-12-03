import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Edit3, LogIn, RefreshCw, Trophy } from 'lucide-react';
import { fetchUserRuns, sanitizeNickname, updatePlayerNickname } from '../firebase';
import type { LeaderboardEntry, QuizMode, UserProfile, UserRunRecord } from '../types/game';

interface RankingViewProps {
  entries: LeaderboardEntry[];
  loading: boolean;
  error: string | null;
  initialMode: QuizMode;
  user: User | null;
  profile: UserProfile | null;
  onSignIn: () => Promise<User | null>;
  onRefresh: () => void;
  onProfileUpdated: (profile: UserProfile) => void;
}

type RankingTab = QuizMode | 'history';

const MODE_LABELS: Record<QuizMode, string> = {
  speed: '스피드 퀴즈',
  timeAttack: '타임 어택',
  survival: '서바이벌',
};

function formatDuration(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDate(ts?: { seconds: number } | null): string {
  if (!ts?.seconds) return '방금 전';
  const d = new Date(ts.seconds * 1000);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function RankingView({
  entries,
  loading,
  error,
  initialMode,
  user,
  profile,
  onSignIn,
  onRefresh,
  onProfileUpdated,
}: RankingViewProps) {
  const [activeTab, setActiveTab] = useState<RankingTab>(initialMode);
  const [runs, setRuns] = useState<UserRunRecord[]>([]);
  const [runsLoading, setRunsLoading] = useState<boolean>(false);

  // Nickname editor
  const [editingName, setEditingName] = useState<boolean>(false);
  const [draftName, setDraftName] = useState<string>(profile?.nickname ?? '');
  const [savingName, setSavingName] = useState<boolean>(false);

  useEffect(() => {
    setActiveTab(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (profile?.nickname) {
      setDraftName(profile.nickname);
    }
  }, [profile?.nickname]);

  useEffect(() => {
    if (activeTab !== 'history' || !user) return;
    let active = true;
    setRunsLoading(true);
    fetchUserRuns(user.uid)
      .then((list) => {
        if (active) setRuns(list);
      })
      .catch(() => {
        if (active) setRuns([]);
      })
      .finally(() => {
        if (active) setRunsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab, user]);

  const filteredEntries = useMemo(() => {
    if (activeTab === 'history') return [];
    return entries.filter((e) => e.mode === activeTab);
  }, [entries, activeTab]);

  const myRankInfo = useMemo(() => {
    if (!user || activeTab === 'history') return null;
    const idx = filteredEntries.findIndex((e) => e.uid === user.uid);
    if (idx === -1) return null;
    return { rank: idx + 1, entry: filteredEntries[idx] };
  }, [filteredEntries, user, activeTab]);

  const handleSaveNickname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;
    const cleaned = sanitizeNickname(draftName);
    setSavingName(true);
    try {
      const updated = await updatePlayerNickname(user.uid, cleaned);
      onProfileUpdated({ ...profile, nickname: updated });
      setEditingName(false);
      onRefresh();
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header & Player Profile Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-slate-800 pb-6">
        <div className="space-y-1.5">
          <h1 className="text-3xl font-bold tracking-tight text-slate-100">실시간 랭킹 보드</h1>
          <p className="text-sm text-slate-400">
            각 퀴즈 모드별 최고 점수와 클리어 시간을 기준으로 순위가 집계됩니다.
          </p>
        </div>

        {/* Signed-in Profile / Nickname Control */}
        {user && profile ? (
          <div className="bg-[#171C26] border border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center gap-4">
            {editingName ? (
              <form onSubmit={handleSaveNickname} className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={24}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="bg-[#0E1117] border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-slate-100 w-40 focus:outline-none focus:border-amber-500"
                  placeholder="닉네임 (최대 24자)"
                />
                <button
                  type="submit"
                  disabled={savingName}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  저장
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingName(false);
                    setDraftName(profile.nickname);
                  }}
                  className="text-xs text-slate-400 hover:text-slate-200 px-2 py-1"
                >
                  취소
                </button>
              </form>
            ) : (
              <>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-100">{profile.nickname}</span>
                    <button
                      type="button"
                      onClick={() => setEditingName(true)}
                      aria-label="닉네임 수정"
                      className="text-slate-400 hover:text-amber-400 transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-xs text-slate-400 font-metric">
                    누적 정답 {profile.totalSolved}문제
                  </div>
                </div>
                {myRankInfo && (
                  <div className="border-l border-slate-800 pl-4">
                    <div className="text-[11px] text-slate-400">현재 모드 순위</div>
                    <div className="text-sm font-bold font-metric text-amber-400">
                      #{myRankInfo.rank} · {myRankInfo.entry.score.toLocaleString()}점
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void onSignIn()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap self-start lg:self-auto"
          >
            <LogIn className="w-3.5 h-3.5" />
            Google 로그인하여 내 순위 등록
          </button>
        )}
      </div>

      {/* Mode Filter Tabs + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-[#171C26] border border-slate-800 rounded-lg">
          {(['speed', 'timeAttack', 'survival'] as QuizMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setActiveTab(m)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === m
                  ? 'bg-slate-100 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {MODE_LABELS[m]}
            </button>
          ))}
          {user && (
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'history'
                  ? 'bg-slate-100 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              내 플레이 기록
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 border border-slate-800 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          새로고침
        </button>
      </div>

      {/* Content Table */}
      {activeTab === 'history' ? (
        <div className="bg-[#171C26] border border-slate-800 rounded-xl overflow-hidden">
          {runsLoading ? (
            <div className="p-10 text-center text-sm text-slate-400">기록을 불러오는 중입니다...</div>
          ) : runs.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              아직 완료한 퀴즈 기록이 없습니다. 퀴즈 모드에 도전해 보세요!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0E1117]/50">
                    <th className="py-3.5 px-5 font-medium">모드</th>
                    <th className="py-3.5 px-5 font-medium text-right">점수</th>
                    <th className="py-3.5 px-5 font-medium text-right">정답 수</th>
                    <th className="py-3.5 px-5 font-medium text-right">정확도</th>
                    <th className="py-3.5 px-5 font-medium text-right">소요 시간</th>
                    <th className="py-3.5 px-5 font-medium text-right">일시</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-sm">
                  {runs.map((run) => (
                    <tr key={run.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3.5 px-5 font-medium text-slate-200">
                        {MODE_LABELS[run.mode]}
                      </td>
                      <td className="py-3.5 px-5 text-right font-metric font-bold text-amber-400">
                        {run.score.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-5 text-right font-metric text-slate-300">
                        {run.solvedCount}문제
                      </td>
                      <td className="py-3.5 px-5 text-right font-metric text-emerald-400">
                        {run.accuracy}%
                      </td>
                      <td className="py-3.5 px-5 text-right font-metric text-slate-300">
                        {formatDuration(run.elapsedMs)}
                      </td>
                      <td className="py-3.5 px-5 text-right font-metric text-xs text-slate-500">
                        {formatDate(run.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-[#171C26] border border-slate-800 rounded-xl overflow-hidden">
          {error ? (
            <div className="p-10 text-center space-y-2">
              <div className="text-sm text-rose-400">{error}</div>
              <button
                type="button"
                onClick={onRefresh}
                className="text-xs text-amber-400 hover:underline"
              >
                다시 불러오기
              </button>
            </div>
          ) : loading ? (
            <div className="p-10 text-center text-sm text-slate-400">
              실시간 랭킹을 불러오는 중입니다...
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Trophy className="w-8 h-8 text-slate-600 mx-auto" />
              <div className="text-sm font-medium text-slate-300">
                아직 {MODE_LABELS[activeTab]} 부문에 등록된 기록이 없습니다.
              </div>
              <p className="text-xs text-slate-500">
                첫 번째 챔피언으로 이름을 올려 보세요!
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0E1117]/50">
                    <th className="py-3.5 px-5 font-medium w-20">순위</th>
                    <th className="py-3.5 px-5 font-medium">도전자</th>
                    <th className="py-3.5 px-5 font-medium text-right">최고 점수</th>
                    <th className="py-3.5 px-5 font-medium text-right">정답 수</th>
                    <th className="py-3.5 px-5 font-medium text-right">정확도</th>
                    <th className="py-3.5 px-5 font-medium text-right">소요 시간</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-sm">
                  {filteredEntries.map((entry, idx) => {
                    const rank = idx + 1;
                    const isMe = user?.uid === entry.uid;
                    return (
                      <tr
                        key={entry.id}
                        className={`transition-colors ${
                          isMe ? 'bg-amber-500/10' : 'hover:bg-slate-800/30'
                        }`}
                      >
                        <td className="py-3.5 px-5 font-metric font-bold">
                          <span
                            className={
                              rank === 1
                                ? 'text-amber-400'
                                : rank === 2
                                  ? 'text-slate-200'
                                  : rank === 3
                                    ? 'text-amber-600'
                                    : 'text-slate-500'
                            }
                          >
                            #{rank}
                          </span>
                        </td>
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-100">{entry.nickname}</span>
                            {isMe && (
                              <span className="text-xs font-medium text-amber-400">(나)</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-5 text-right font-metric font-bold text-amber-400">
                          {entry.score.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-5 text-right font-metric text-slate-300">
                          {entry.solvedCount}문제
                        </td>
                        <td className="py-3.5 px-5 text-right font-metric text-emerald-400">
                          {entry.accuracy}%
                        </td>
                        <td className="py-3.5 px-5 text-right font-metric text-slate-300">
                          {formatDuration(entry.elapsedMs)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
