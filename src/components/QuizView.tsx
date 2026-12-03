import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Flame,
  Heart,
  Lightbulb,
  LogIn,
  Minus,
  Plus,
  RotateCcw,
  SkipForward,
  Trophy,
  XCircle,
} from 'lucide-react';
import { DIFFICULTY_META } from '../engine/curatedPuzzles';
import { buildSpeedQuizDeck, generateEscalatingPuzzle } from '../engine/puzzleGenerator';
import { formatTargetLabel, generateSmartHint } from '../engine/puzzleSolver';
import { saveQuizResult } from '../firebase';
import type {
  QuizMode,
  QuizQuestionRecord,
  QuizRunSummary,
  SolvedPuzzle,
  UserProfile,
} from '../types/game';
import { soundEngine } from '../utils/sound';
import { NemoBoard, type HighlightOverlay } from './NemoBoard';
import { SolutionExplorer } from './SolutionExplorer';

interface QuizViewProps {
  user: User | null;
  profile: UserProfile | null;
  onSignIn: () => Promise<User | null>;
  onProfileUpdated: (profile: UserProfile) => void;
  onGoToRanking: (mode: QuizMode) => void;
}

type QuizPhase = 'MODE_SELECT' | 'PLAYING' | 'ROUND_FEEDBACK' | 'SUMMARY';

const TIME_ATTACK_SECONDS = 180;
const SURVIVAL_MAX_HEARTS = 3;

const MODE_CARDS: Array<{
  mode: QuizMode;
  title: string;
  ruleSummary: string;
  detail: string;
  metricLabel: string;
}> = [
  {
    mode: 'speed',
    title: '스피드 퀴즈',
    ruleSummary: '5문제 · 입문에서 마스터까지',
    detail:
      '단계적으로 어려워지는 5개의 보드를 정확하고 빠르게 해결하세요. 첫 시도 정답과 남은 시간, 연속 콤보에 따라 높은 점수가 주어집니다.',
    metricLabel: '총 5라운드',
  },
  {
    mode: 'timeAttack',
    title: '타임 어택',
    ruleSummary: '180초 제한 · 무한 출제',
    detail:
      '3분 동안 최대한 많은 네모 세기 문제를 해결하는 속도전입니다. 연속 정답 시 콤보 보너스가 커지며, 건너뛰기는 10초가 차감됩니다.',
    metricLabel: '제한 3분',
  },
  {
    mode: 'survival',
    title: '서바이벌',
    ruleSummary: '기회 3번 · 난이도 상승',
    detail:
      '오답 시 하트가 1개 줄어듭니다. 라운드가 쌓일수록 구멍 격자와 조건부 타깃(N 이상)이 등장합니다. 한계까지 생존해 보세요.',
    metricLabel: '하트 3개',
  },
];

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function QuizView({
  user,
  profile,
  onSignIn,
  onProfileUpdated,
  onGoToRanking,
}: QuizViewProps) {
  const [phase, setPhase] = useState<QuizPhase>('MODE_SELECT');
  const [mode, setMode] = useState<QuizMode>('speed');

  // Active game state
  const [speedDeck, setSpeedDeck] = useState<SolvedPuzzle[]>([]);
  const [currentPuzzle, setCurrentPuzzle] = useState<SolvedPuzzle | null>(null);
  const [roundIndex, setRoundIndex] = useState<number>(0);
  const [score, setScore] = useState<number>(0);
  const [streak, setStreak] = useState<number>(0);
  const [maxStreak, setMaxStreak] = useState<number>(0);
  const [hearts, setHearts] = useState<number>(SURVIVAL_MAX_HEARTS);
  const [attemptsOnCurrent, setAttemptsOnCurrent] = useState<number>(0);
  const [hintUsedOnCurrent, setHintUsedOnCurrent] = useState<boolean>(false);
  const [answerInput, setAnswerInput] = useState<string>('');
  const [inlineNotice, setInlineNotice] = useState<string>('');
  const [records, setRecords] = useState<QuizQuestionRecord[]>([]);

  // Timers
  const [runStartTime, setRunStartTime] = useState<number>(0);
  const [questionStartTime, setQuestionStartTime] = useState<number>(0);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [remainingSec, setRemainingSec] = useState<number>(TIME_ATTACK_SECONDS);

  // Feedback & Summary state
  const [lastFeedback, setLastFeedback] = useState<{
    correct: boolean;
    pointsEarned: number;
    expected: number;
    entered: number | null;
  } | null>(null);
  const [summary, setSummary] = useState<QuizRunSummary | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'newRecord' | 'error'>(
    'idle'
  );
  const [saveErrorMsg, setSaveErrorMsg] = useState<string>('');

  // Review state inside summary
  const [reviewIdx, setReviewIdx] = useState<number | null>(null);
  const [reviewOverlays, setReviewOverlays] = useState<HighlightOverlay[]>([]);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const hasSubmittedCurrentSummary = useRef<boolean>(false);

  const persistSummaryIfSignedIn = useCallback(
    async (
      targetSummary: QuizRunSummary,
      activeUser: User | null,
      activeProfile: UserProfile | null
    ) => {
      if (!activeUser || hasSubmittedCurrentSummary.current) return;
      hasSubmittedCurrentSummary.current = true;
      setSaveState('saving');
      setSaveErrorMsg('');
      try {
        const fallbackProfile: UserProfile = activeProfile ?? {
          uid: activeUser.uid,
          nickname: activeUser.displayName || '네모 도전자',
          bestSpeedScore: 0,
          bestTimeAttackScore: 0,
          bestSurvivalScore: 0,
          totalSolved: 0,
        };
        const result = await saveQuizResult(activeUser, fallbackProfile, targetSummary);
        onProfileUpdated(result.updatedProfile);
        setSaveState(result.isNewRecord ? 'newRecord' : 'saved');
      } catch (err) {
        hasSubmittedCurrentSummary.current = false;
        setSaveState('error');
        setSaveErrorMsg(
          err instanceof Error ? '랭킹 저장 중 권한 또는 네트워크 오류가 발생했습니다.' : '저장 실패'
        );
      }
    },
    [onProfileUpdated]
  );

  const finishQuiz = useCallback(
    (
      finalRecords: QuizQuestionRecord[],
      finalScore: number,
      finalMaxStreak: number,
      finalElapsedMs: number,
      quizMode: QuizMode
    ) => {
      const solvedCount = finalRecords.filter((r) => r.isCorrect).length;
      const totalQuestions = finalRecords.length;
      const accuracy =
        totalQuestions > 0 ? Math.round((solvedCount / totalQuestions) * 100) : 0;

      const built: QuizRunSummary = {
        mode: quizMode,
        score: finalScore,
        solvedCount,
        totalQuestions,
        accuracy,
        elapsedMs: finalElapsedMs,
        maxStreak: finalMaxStreak,
        records: finalRecords,
      };

      hasSubmittedCurrentSummary.current = false;
      setSummary(built);
      setPhase('SUMMARY');
      setReviewIdx(finalRecords.length > 0 ? 0 : null);
      soundEngine.playVictory();
      persistSummaryIfSignedIn(built, user, profile);
    },
    [persistSummaryIfSignedIn, user, profile]
  );

  // If user signs in on the Summary screen, auto-save their just-finished run
  useEffect(() => {
    if (phase === 'SUMMARY' && summary && user && !hasSubmittedCurrentSummary.current) {
      persistSummaryIfSignedIn(summary, user, profile);
    }
  }, [phase, summary, user, profile, persistSummaryIfSignedIn]);

  // Live clock during PLAYING
  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const interval = window.setInterval(() => {
      const now = Date.now();
      const diff = now - runStartTime;
      setElapsedMs(diff);

      if (mode === 'timeAttack') {
        const left = Math.max(0, TIME_ATTACK_SECONDS - Math.floor(diff / 1000));
        setRemainingSec(left);
        if (left <= 0) {
          window.clearInterval(interval);
          finishQuiz(records, score, maxStreak, TIME_ATTACK_SECONDS * 1000, 'timeAttack');
        }
      }
    }, 200);
    return () => window.clearInterval(interval);
  }, [phase, mode, runStartTime, records, score, maxStreak, finishQuiz]);

  const startQuiz = (selectedMode: QuizMode) => {
    const now = Date.now();
    setMode(selectedMode);
    setScore(0);
    setStreak(0);
    setMaxStreak(0);
    setHearts(SURVIVAL_MAX_HEARTS);
    setRoundIndex(0);
    setAttemptsOnCurrent(0);
    setHintUsedOnCurrent(false);
    setAnswerInput('');
    setInlineNotice('');
    setRecords([]);
    setLastFeedback(null);
    setSummary(null);
    setSaveState('idle');
    setSaveErrorMsg('');
    setReviewIdx(null);
    setReviewOverlays([]);
    setRunStartTime(now);
    setQuestionStartTime(now);
    setElapsedMs(0);
    setRemainingSec(TIME_ATTACK_SECONDS);

    if (selectedMode === 'speed') {
      const deck = buildSpeedQuizDeck();
      setSpeedDeck(deck);
      setCurrentPuzzle(deck[0]);
    } else {
      setSpeedDeck([]);
      setCurrentPuzzle(generateEscalatingPuzzle(0));
    }

    setPhase('PLAYING');
    window.setTimeout(() => inputRef.current?.focus(), 60);
  };

  const advanceToNextRound = useCallback(
    (nextRoundIdx: number, latestRecords: QuizQuestionRecord[], latestScore: number, latestMaxStreak: number, latestHearts: number) => {
      const now = Date.now();
      const totalElapsed = now - runStartTime;

      if (mode === 'speed' && nextRoundIdx >= speedDeck.length) {
        finishQuiz(latestRecords, latestScore, latestMaxStreak, totalElapsed, 'speed');
        return;
      }

      if (mode === 'survival' && latestHearts <= 0) {
        finishQuiz(latestRecords, latestScore, latestMaxStreak, totalElapsed, 'survival');
        return;
      }

      if (mode === 'timeAttack' && remainingSec <= 0) {
        finishQuiz(latestRecords, latestScore, latestMaxStreak, TIME_ATTACK_SECONDS * 1000, 'timeAttack');
        return;
      }

      setRoundIndex(nextRoundIdx);
      setAttemptsOnCurrent(0);
      setHintUsedOnCurrent(false);
      setAnswerInput('');
      setInlineNotice('');
      setLastFeedback(null);
      setQuestionStartTime(now);

      if (mode === 'speed') {
        setCurrentPuzzle(speedDeck[nextRoundIdx]);
      } else {
        setCurrentPuzzle(generateEscalatingPuzzle(nextRoundIdx));
      }

      setPhase('PLAYING');
      window.setTimeout(() => inputRef.current?.focus(), 60);
    },
    [mode, speedDeck, runStartTime, remainingSec, finishQuiz]
  );

  const calculatePoints = (
    puzzle: SolvedPuzzle,
    timeMs: number,
    attempts: number,
    usedHint: boolean,
    nextStreak: number
  ): number => {
    const base = DIFFICULTY_META[puzzle.difficulty].points;
    const speedBonus = Math.max(0, Math.round(90 - timeMs / 500));
    const comboBonus = Math.min(120, Math.max(0, nextStreak - 1) * 25);
    const attemptMultiplier = attempts === 1 ? 1 : 0.65;
    const hintMultiplier = usedHint ? 0.7 : 1;
    return Math.round((base + speedBonus + comboBonus) * attemptMultiplier * hintMultiplier);
  };

  const handleSubmitAnswer = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentPuzzle || phase !== 'PLAYING') return;

    const parsed = Number.parseInt(answerInput, 10);
    if (Number.isNaN(parsed) || parsed < 0) {
      setInlineNotice('0 이상의 숫자를 입력해 주세요.');
      return;
    }

    const attemptCount = attemptsOnCurrent + 1;
    const qTimeMs = Date.now() - questionStartTime;

    if (parsed === currentPuzzle.answerCount) {
      const nextStreak = streak + 1;
      const nextMax = Math.max(maxStreak, nextStreak);
      const pts = calculatePoints(currentPuzzle, qTimeMs, attemptCount, hintUsedOnCurrent, nextStreak);
      const nextScore = score + pts;

      const record: QuizQuestionRecord = {
        puzzle: currentPuzzle,
        userAnswer: parsed,
        isCorrect: true,
        attemptsUsed: attemptCount,
        usedHint: hintUsedOnCurrent,
        timeMs: qTimeMs,
        pointsEarned: pts,
      };
      const nextRecords = [...records, record];

      setStreak(nextStreak);
      setMaxStreak(nextMax);
      setScore(nextScore);
      setRecords(nextRecords);
      setLastFeedback({
        correct: true,
        pointsEarned: pts,
        expected: currentPuzzle.answerCount,
        entered: parsed,
      });
      soundEngine.playCorrect();

      if (mode === 'timeAttack') {
        // Snappy auto-advance in Time Attack
        advanceToNextRound(roundIndex + 1, nextRecords, nextScore, nextMax, hearts);
      } else {
        setPhase('ROUND_FEEDBACK');
      }
      return;
    }

    // Wrong answer handling
    soundEngine.playWrong();

    // Speed quiz allows 1 retry before failing the round
    if (mode === 'speed' && attemptCount < 2) {
      setAttemptsOnCurrent(attemptCount);
      setInlineNotice(`오답입니다 (${parsed}개). 한 번 더 도전할 수 있습니다!`);
      setAnswerInput('');
      inputRef.current?.focus();
      return;
    }

    const nextHearts = mode === 'survival' ? Math.max(0, hearts - 1) : hearts;
    const record: QuizQuestionRecord = {
      puzzle: currentPuzzle,
      userAnswer: parsed,
      isCorrect: false,
      attemptsUsed: attemptCount,
      usedHint: hintUsedOnCurrent,
      timeMs: qTimeMs,
      pointsEarned: 0,
    };
    const nextRecords = [...records, record];

    setStreak(0);
    setHearts(nextHearts);
    setRecords(nextRecords);
    setLastFeedback({
      correct: false,
      pointsEarned: 0,
      expected: currentPuzzle.answerCount,
      entered: parsed,
    });

    if (mode === 'timeAttack') {
      // Small visual notice & move forward in Time Attack
      setInlineNotice(`오답! 정답은 ${currentPuzzle.answerCount}개였습니다.`);
      advanceToNextRound(roundIndex + 1, nextRecords, score, maxStreak, nextHearts);
    } else {
      setPhase('ROUND_FEEDBACK');
    }
  };

  const handleSkip = () => {
    if (!currentPuzzle || phase !== 'PLAYING') return;
    soundEngine.playWrong();
    const qTimeMs = Date.now() - questionStartTime;

    const record: QuizQuestionRecord = {
      puzzle: currentPuzzle,
      userAnswer: null,
      isCorrect: false,
      attemptsUsed: attemptsOnCurrent,
      usedHint: hintUsedOnCurrent,
      timeMs: qTimeMs,
      pointsEarned: 0,
    };
    const nextRecords = [...records, record];
    const nextHearts = mode === 'survival' ? Math.max(0, hearts - 1) : hearts;

    setStreak(0);
    setHearts(nextHearts);
    setRecords(nextRecords);

    if (mode === 'timeAttack') {
      // -10s penalty on skip
      setRunStartTime((prev) => prev - 10000);
      advanceToNextRound(roundIndex + 1, nextRecords, score, maxStreak, nextHearts);
      return;
    }

    setLastFeedback({
      correct: false,
      pointsEarned: 0,
      expected: currentPuzzle.answerCount,
      entered: null,
    });
    setPhase('ROUND_FEEDBACK');
  };

  const adjustQuizInput = (delta: number) => {
    const current = Number.parseInt(answerInput, 10);
    const base = Number.isNaN(current) ? 0 : current;
    setAnswerInput(String(Math.max(0, base + delta)));
    setInlineNotice('');
  };

  const reviewRecord = useMemo(() => {
    if (!summary || reviewIdx === null) return null;
    return summary.records[reviewIdx] ?? null;
  }, [summary, reviewIdx]);

  // --- PHASE 1: MODE SELECT ---
  if (phase === 'MODE_SELECT') {
    return (
      <div className="space-y-8">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl font-bold tracking-tight text-slate-100 [text-wrap:balance]">
            퀴즈 모드 선택
          </h1>
          <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
            매 판 새로운 격자 배열과 타깃 조건으로 실력을 겨루고 글로벌 랭킹에 기록을 남기세요.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {MODE_CARDS.map((card) => {
            const bestScore =
              profile &&
              (card.mode === 'speed'
                ? profile.bestSpeedScore
                : card.mode === 'timeAttack'
                  ? profile.bestTimeAttackScore
                  : profile.bestSurvivalScore);

            return (
              <div
                key={card.mode}
                className="bg-[#171C26] border border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-6 hover:border-slate-700 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-medium text-amber-400">{card.metricLabel}</span>
                    {bestScore !== null && bestScore !== undefined && bestScore > 0 && (
                      <span className="font-metric text-slate-300">최고 {bestScore.toLocaleString()}점</span>
                    )}
                  </div>
                  <h2 className="text-xl font-bold text-slate-100">{card.title}</h2>
                  <div className="text-xs font-medium text-slate-300">{card.ruleSummary}</div>
                  <p className="text-sm text-slate-400 leading-relaxed">{card.detail}</p>
                </div>

                <button
                  type="button"
                  onClick={() => startQuiz(card.mode)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
                >
                  도전 시작
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>

        <div className="bg-[#171C26]/70 border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-sm text-slate-300">
            {user ? (
              <>
                <span className="font-semibold text-slate-100">{profile?.nickname || user.displayName}</span>
                님의 퀴즈 점수는 완료 시 실시간 랭킹에 자동 등록됩니다.
              </>
            ) : (
              <>게스트로도 모든 퀴즈를 플레이할 수 있으며, 완료 후 Google 로그인으로 랭킹에 등록할 수 있습니다.</>
            )}
          </div>
          {!user && (
            <button
              type="button"
              onClick={() => void onSignIn()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border border-slate-700 text-slate-200 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <LogIn className="w-3.5 h-3.5" />
              Google 로그인
            </button>
          )}
        </div>
      </div>
    );
  }

  // --- PHASE 4: SUMMARY ---
  if (phase === 'SUMMARY' && summary) {
    const modeTitle = MODE_CARDS.find((c) => c.mode === summary.mode)?.title ?? '퀴즈';
    return (
      <div className="space-y-8">
        <div className="bg-[#171C26] border border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-6">
            <div className="space-y-1">
              <div className="text-xs text-slate-400">
                {modeTitle} 결과 리포트 · {formatMs(summary.elapsedMs)} 소요
              </div>
              <h1 className="text-3xl font-bold text-slate-100">
                최종 점수 <span className="font-metric text-amber-400">{summary.score.toLocaleString()}</span>점
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => startQuiz(summary.mode)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                다시 도전
              </button>
              <button
                type="button"
                onClick={() => onGoToRanking(summary.mode)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-slate-700 text-slate-200 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Trophy className="w-4 h-4 text-amber-400" />
                랭킹 보기
              </button>
              <button
                type="button"
                onClick={() => setPhase('MODE_SELECT')}
                className="px-4 py-2.5 text-sm font-medium text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap"
              >
                다른 모드
              </button>
            </div>
          </div>

          {/* 4-column KPI strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-[#0E1117] border border-slate-800/90 rounded-lg p-4">
              <div className="text-xs text-slate-400">정답 문제</div>
              <div className="text-2xl font-bold font-metric text-slate-100 mt-1">
                {summary.solvedCount} / {summary.totalQuestions}
              </div>
            </div>
            <div className="bg-[#0E1117] border border-slate-800/90 rounded-lg p-4">
              <div className="text-xs text-slate-400">정확도</div>
              <div className="text-2xl font-bold font-metric text-emerald-400 mt-1">
                {summary.accuracy}%
              </div>
            </div>
            <div className="bg-[#0E1117] border border-slate-800/90 rounded-lg p-4">
              <div className="text-xs text-slate-400">최대 콤보</div>
              <div className="text-2xl font-bold font-metric text-amber-400 mt-1">
                {summary.maxStreak}연속
              </div>
            </div>
            <div className="bg-[#0E1117] border border-slate-800/90 rounded-lg p-4">
              <div className="text-xs text-slate-400">소요 시간</div>
              <div className="text-2xl font-bold font-metric text-slate-100 mt-1">
                {formatMs(summary.elapsedMs)}
              </div>
            </div>
          </div>

          {/* Ranking Submission Banner */}
          <div className="pt-1">
            {user ? (
              <div className="flex items-center justify-between gap-3 text-sm bg-[#0E1117] border border-slate-800 rounded-lg px-4 py-3">
                {saveState === 'saving' && (
                  <span className="text-slate-300">랭킹 서버에 점수를 저장하는 중입니다...</span>
                )}
                {saveState === 'newRecord' && (
                  <span className="text-emerald-400 font-medium">
                    개인 최고 기록을 경신하여 실시간 랭킹에 등록되었습니다!
                  </span>
                )}
                {saveState === 'saved' && (
                  <span className="text-slate-300">
                    플레이 기록이 저장되었습니다. (랭킹에는 모드별 최고 점수가 반영됩니다)
                  </span>
                )}
                {saveState === 'error' && (
                  <div className="flex items-center justify-between w-full gap-3">
                    <span className="text-rose-400">{saveErrorMsg}</span>
                    <button
                      type="button"
                      onClick={() => void persistSummaryIfSignedIn(summary, user, profile)}
                      className="text-xs font-medium text-amber-400 hover:underline whitespace-nowrap"
                    >
                      다시 저장
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-500/10 border border-amber-500/30 rounded-lg px-4 py-3">
                <span className="text-sm text-amber-100">
                  Google 로그인하면 방금 달성한 <strong className="font-metric">{summary.score.toLocaleString()}점</strong>을 실시간 랭킹에 바로 등록할 수 있습니다.
                </span>
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  로그인하고 등록
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Question-by-Question Review */}
        {summary.records.length > 0 && (
          <div className="grid grid-cols-1 xl:grid-cols-[320px_1fr] gap-6 items-start">
            <div className="bg-[#171C26] border border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-100">문제별 복기</h2>
              <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
                {summary.records.map((rec, idx) => {
                  const selected = reviewIdx === idx;
                  return (
                    <button
                      key={`${rec.puzzle.id}-${idx}`}
                      type="button"
                      onClick={() => setReviewIdx(idx)}
                      className={`w-full text-left px-3.5 py-3 rounded-lg border transition-colors ${
                        selected
                          ? 'bg-amber-500/12 border-amber-500/70'
                          : 'bg-[#0E1117] border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-200 truncate">
                          Q{idx + 1}. {rec.puzzle.title}
                        </span>
                        {rec.isCorrect ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] font-metric text-slate-400 mt-1">
                        <span>내 답: {rec.userAnswer === null ? '건너뜀' : `${rec.userAnswer}개`}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-400">정답: {rec.puzzle.answerCount}개</span>
                        <span aria-hidden="true">·</span>
                        <span>+{rec.pointsEarned}점</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {reviewRecord && (
              <div className="space-y-5">
                <NemoBoard
                  grid={reviewRecord.puzzle.grid}
                  target={reviewRecord.puzzle.target}
                  condition={reviewRecord.puzzle.condition}
                  overlays={reviewOverlays}
                  interactive={false}
                />
                <SolutionExplorer
                  puzzle={reviewRecord.puzzle}
                  onOverlaysChange={setReviewOverlays}
                />
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // --- PHASE 2 & 3: PLAYING / ROUND FEEDBACK ---
  if (!currentPuzzle) return null;
  const diffMeta = DIFFICULTY_META[currentPuzzle.difficulty];

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Unobtrusive Top HUD */}
      <div className="bg-[#171C26] border border-slate-800 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 text-sm">
          <span className="font-semibold text-slate-100">
            {mode === 'speed' && `라운드 ${roundIndex + 1} / ${speedDeck.length}`}
            {mode === 'timeAttack' && `타임 어택 · 문제 ${roundIndex + 1}`}
            {mode === 'survival' && `서바이벌 · 스테이지 ${roundIndex + 1}`}
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className={`text-xs font-semibold ${diffMeta.color}`}>{diffMeta.label}</span>
        </div>

        <div className="flex items-center gap-5 text-sm font-metric">
          {mode === 'survival' && (
            <div className="flex items-center gap-1.5 text-rose-400" aria-label={`남은 하트 ${hearts}개`}>
              <Heart className="w-4 h-4 fill-rose-500 text-rose-500" />
              <span>{hearts}/{SURVIVAL_MAX_HEARTS}</span>
            </div>
          )}

          <div
            className={`flex items-center gap-1.5 ${
              mode === 'timeAttack' && remainingSec <= 20 ? 'text-rose-400 font-bold' : 'text-slate-300'
            }`}
          >
            <Clock className="w-4 h-4 text-slate-400" />
            <span>{mode === 'timeAttack' ? formatMs(remainingSec * 1000) : formatMs(elapsedMs)}</span>
          </div>

          {streak >= 2 && (
            <div className="flex items-center gap-1 text-amber-400">
              <Flame className="w-4 h-4" />
              <span>{streak}콤보</span>
            </div>
          )}

          <div className="text-amber-400 font-bold">{score.toLocaleString()}점</div>

          <button
            type="button"
            onClick={() => setPhase('MODE_SELECT')}
            className="text-xs font-sans text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap"
          >
            나가기
          </button>
        </div>
      </div>

      {/* Board Area */}
      <NemoBoard
        grid={currentPuzzle.grid}
        target={currentPuzzle.target}
        condition={currentPuzzle.condition}
        interactive={phase === 'PLAYING'}
        showDragSum={false}
      />

      {/* Action / Feedback Panel */}
      {phase === 'PLAYING' ? (
        <div className="bg-[#171C26] border border-slate-800 rounded-xl p-5 space-y-4">
          <form
            onSubmit={handleSubmitAnswer}
            className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4"
          >
            <div className="flex items-center gap-2">
              <label htmlFor="quiz-answer-input" className="text-sm font-medium text-slate-300 whitespace-nowrap mr-1">
                정답 입력
              </label>
              <button
                type="button"
                onClick={() => adjustQuizInput(-1)}
                aria-label="감소"
                className="p-2.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                ref={inputRef}
                id="quiz-answer-input"
                type="number"
                min={0}
                max={999}
                value={answerInput}
                onChange={(e) => {
                  setAnswerInput(e.target.value);
                  if (inlineNotice) setInlineNotice('');
                }}
                placeholder="개수"
                className="w-28 text-center font-metric text-xl font-bold bg-[#0E1117] border border-slate-700 rounded-lg py-2 px-3 text-slate-100 focus:outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={() => adjustQuizInput(1)}
                aria-label="증가"
                className="p-2.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 text-sm font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
              >
                제출
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={hintUsedOnCurrent}
                onClick={() => setHintUsedOnCurrent(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                힌트 (-30%)
              </button>
              <button
                type="button"
                onClick={handleSkip}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <SkipForward className="w-3.5 h-3.5" />
                {mode === 'timeAttack' ? '건너뛰기 (-10초)' : '건너뛰기'}
              </button>
            </div>
          </form>

          {inlineNotice && (
            <div className="text-sm text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-4 py-2.5">
              {inlineNotice}
            </div>
          )}

          {hintUsedOnCurrent && (
            <div className="flex items-start gap-2.5 text-sm text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg px-4 py-3">
              <Lightbulb className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{generateSmartHint(currentPuzzle)}</span>
            </div>
          )}
        </div>
      ) : (
        /* ROUND_FEEDBACK */
        lastFeedback && (
          <div className="bg-[#171C26] border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              {lastFeedback.correct ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div>
                <h3 className="text-base font-bold text-slate-100">
                  {lastFeedback.correct
                    ? `정답입니다! (+${lastFeedback.pointsEarned}점)`
                    : `아쉽습니다! 정답은 ${lastFeedback.expected}개입니다.`}
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  {lastFeedback.correct
                    ? `타깃 ${formatTargetLabel(currentPuzzle.target, currentPuzzle.condition)} 조건의 네모 ${lastFeedback.expected}개를 정확히 찾아냈습니다.`
                    : mode === 'survival' && hearts === 0
                      ? '남은 하트를 모두 소진했습니다. 결과 리포트를 확인해 주세요.'
                      : '퀴즈 종료 후 복기 화면에서 모든 정답 네모의 위치를 자세히 확인할 수 있습니다.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => advanceToNextRound(roundIndex + 1, records, score, maxStreak, hearts)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              {(mode === 'speed' && roundIndex + 1 >= speedDeck.length) ||
              (mode === 'survival' && hearts <= 0)
                ? '결과 보기'
                : '다음 문제'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )
      )}
    </div>
  );
}
