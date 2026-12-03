import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Lightbulb,
  Minus,
  Plus,
  RotateCcw,
  Shuffle,
  XCircle,
} from 'lucide-react';
import { CURATED_PUZZLES, DIFFICULTY_META } from '../engine/curatedPuzzles';
import { generateRandomPuzzle } from '../engine/puzzleGenerator';
import { formatTargetLabel, generateSmartHint, rectKey } from '../engine/puzzleSolver';
import type { Difficulty, Rect, SolvedPuzzle } from '../types/game';
import { soundEngine } from '../utils/sound';
import { NemoBoard, type HighlightOverlay } from './NemoBoard';
import { SolutionExplorer } from './SolutionExplorer';

type PracticeSubMode = 'count' | 'discover';

const SOLVED_STORAGE_KEY = 'nemo_segi_practice_solved';

export function PracticeView() {
  const [activePuzzle, setActivePuzzle] = useState<SolvedPuzzle>(CURATED_PUZZLES[0]);
  const [subMode, setSubMode] = useState<PracticeSubMode>('count');
  const [stageFilter, setStageFilter] = useState<'all' | 'original' | 'curated'>('all');

  // Count mode state
  const [inputValue, setInputValue] = useState<string>('');
  const [status, setStatus] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [showHint, setShowHint] = useState<boolean>(false);
  const [showSolution, setShowSolution] = useState<boolean>(false);
  const [solutionOverlays, setSolutionOverlays] = useState<HighlightOverlay[]>([]);

  // Discover mode state
  const [discoveredRects, setDiscoveredRects] = useState<Rect[]>([]);
  const [discoverFeedback, setDiscoverFeedback] = useState<string>('');

  // Persisted solved IDs for practice progress
  const [solvedIds, setSolvedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(SOLVED_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  const markSolved = useCallback((id: string) => {
    setSolvedIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      try {
        localStorage.setItem(SOLVED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const resetPuzzleState = useCallback(() => {
    setInputValue('');
    setStatus('idle');
    setShowHint(false);
    setShowSolution(false);
    setSolutionOverlays([]);
    setDiscoveredRects([]);
    setDiscoverFeedback('');
  }, []);

  const selectPuzzle = (puzzle: SolvedPuzzle) => {
    setActivePuzzle(puzzle);
    resetPuzzleState();
  };

  const handleGenerateRandom = (difficulty: Difficulty) => {
    const fresh = generateRandomPuzzle(difficulty);
    setActivePuzzle(fresh);
    resetPuzzleState();
  };

  const handleSubmitCount = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const parsed = Number.parseInt(inputValue, 10);
    if (Number.isNaN(parsed) || parsed < 0) return;

    if (parsed === activePuzzle.answerCount) {
      setStatus('correct');
      setShowSolution(true);
      markSolved(activePuzzle.id);
      soundEngine.playCorrect();
    } else {
      setStatus('wrong');
      soundEngine.playWrong();
    }
  };

  const adjustInput = (delta: number) => {
    const current = Number.parseInt(inputValue, 10);
    const base = Number.isNaN(current) ? 0 : current;
    const next = Math.max(0, base + delta);
    setInputValue(String(next));
    setStatus('idle');
  };

  const handleDiscoverDrag = useCallback(
    (rect: Rect, hasHole: boolean) => {
      if (subMode !== 'discover' || showSolution) return;
      if (hasHole) {
        setDiscoverFeedback('빈 공간(구멍)이 포함된 영역은 직사각형이 될 수 없습니다.');
        soundEngine.playWrong();
        return;
      }

      const isMatch =
        activePuzzle.condition === 'exact'
          ? rect.sum === activePuzzle.target
          : rect.sum >= activePuzzle.target;

      if (!isMatch) {
        setDiscoverFeedback(`선택한 영역의 합은 ${rect.sum}입니다. 타깃 조건과 다릅니다.`);
        return;
      }

      const key = rectKey(rect);
      const alreadyFound = discoveredRects.some((r) => rectKey(r) === key);
      if (alreadyFound) {
        setDiscoverFeedback('이미 찾은 네모입니다. 다른 위치나 크기를 찾아보세요.');
        return;
      }

      const nextFound = [...discoveredRects, rect];
      setDiscoveredRects(nextFound);
      soundEngine.playDiscover();

      if (nextFound.length === activePuzzle.answerCount) {
        setDiscoverFeedback(`축하합니다! 모든 ${activePuzzle.answerCount}개의 네모를 찾았습니다.`);
        setStatus('correct');
        markSolved(activePuzzle.id);
        soundEngine.playCorrect();
      } else {
        setDiscoverFeedback(
          `새로운 네모 발견! (${nextFound.length}/${activePuzzle.answerCount})`
        );
      }
    },
    [subMode, showSolution, activePuzzle, discoveredRects, markSolved]
  );

  // Sync overlays between solution explorer and discovery mode
  const activeOverlays = useMemo<HighlightOverlay[]>(() => {
    if (showSolution) return solutionOverlays;
    if (subMode === 'discover') {
      return discoveredRects.map((rect, idx) => ({ rect, colorIndex: idx }));
    }
    return [];
  }, [showSolution, solutionOverlays, subMode, discoveredRects]);

  // If answerCount is 0 in discover mode, let user confirm "0개 없음"
  useEffect(() => {
    if (subMode === 'discover' && activePuzzle.answerCount === 0) {
      setDiscoverFeedback('이 보드에는 조건을 만족하는 네모가 없을 수도 있습니다. 꼼꼼히 확인해 보세요.');
    }
  }, [subMode, activePuzzle.answerCount]);

  const filteredStages = useMemo(() => {
    if (stageFilter === 'all') return CURATED_PUZZLES;
    return CURATED_PUZZLES.filter((p) => p.source === stageFilter);
  }, [stageFilter]);

  const diffMeta = DIFFICULTY_META[activePuzzle.difficulty];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-8 items-start">
      {/* Main Puzzle Stage */}
      <div className="space-y-6">
        {/* Stage Header & Sub-mode Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className={`font-semibold ${diffMeta.color}`}>{diffMeta.label}</span>
              <span aria-hidden="true">·</span>
              <span className="font-metric">
                {activePuzzle.grid.length}×{activePuzzle.grid[0].length} 격자
              </span>
              <span aria-hidden="true">·</span>
              <span>
                타깃 {formatTargetLabel(activePuzzle.target, activePuzzle.condition)}
              </span>
              {activePuzzle.source === 'original' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-300">방송 기출</span>
                </>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-100">
              {activePuzzle.title}
            </h1>
            <p className="text-sm text-slate-400">{activePuzzle.subtitle}</p>
          </div>

          {/* Interactive Mode Switch */}
          <div className="inline-flex items-center gap-1 p-1 bg-[#171C26] border border-slate-800 rounded-lg shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => {
                setSubMode('count');
                setShowSolution(false);
                setSolutionOverlays([]);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subMode === 'count'
                  ? 'bg-slate-100 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              개수 맞히기
            </button>
            <button
              type="button"
              onClick={() => {
                setSubMode('discover');
                setShowSolution(false);
                setSolutionOverlays([]);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subMode === 'discover'
                  ? 'bg-slate-100 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              직접 찾아보기
            </button>
          </div>
        </div>

        {/* Interactive Board */}
        <NemoBoard
          grid={activePuzzle.grid}
          target={activePuzzle.target}
          condition={activePuzzle.condition}
          overlays={activeOverlays}
          interactive={true}
          showDragSum={true}
          onRectSelect={subMode === 'discover' ? handleDiscoverDrag : undefined}
        />

        {/* Answer Input / Discovery Control Bar */}
        <div className="bg-[#171C26] border border-slate-800 rounded-xl p-5 space-y-4">
          {subMode === 'count' ? (
            <form
              onSubmit={handleSubmitCount}
              className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4"
            >
              <div className="flex items-center gap-2">
                <label htmlFor="practice-answer-input" className="text-sm font-medium text-slate-300 whitespace-nowrap mr-1">
                  네모 개수
                </label>
                <button
                  type="button"
                  onClick={() => adjustInput(-1)}
                  aria-label="개수 감소"
                  className="p-2.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  id="practice-answer-input"
                  type="number"
                  min={0}
                  max={999}
                  value={inputValue}
                  onChange={(e) => {
                    setInputValue(e.target.value);
                    if (status !== 'idle') setStatus('idle');
                  }}
                  placeholder="0"
                  className="w-24 text-center font-metric text-lg font-bold bg-[#0E1117] border border-slate-700 rounded-lg py-2 px-3 text-slate-100 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => adjustInput(1)}
                  aria-label="개수 증가"
                  className="p-2.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-sm font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
                >
                  정답 확인
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowHint((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                  힌트
                </button>
                <button
                  type="button"
                  onClick={() => setShowSolution((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5 text-sky-400" />
                  {showSolution ? '해설 숨기기' : '정답 해설'}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-sm font-medium text-slate-200">
                  발견한 네모:{' '}
                  <span className="font-metric text-amber-400 font-bold">
                    {discoveredRects.length}
                  </span>{' '}
                  / <span className="font-metric text-slate-400">{activePuzzle.answerCount}</span>
                </div>
                <p className="text-xs text-slate-400">
                  {discoverFeedback || '보드 위를 드래그해 조건을 만족하는 모든 네모를 직접 찾아보세요.'}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activePuzzle.answerCount === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatus('correct');
                      setShowSolution(true);
                      markSolved(activePuzzle.id);
                      soundEngine.playCorrect();
                    }}
                    className="px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
                  >
                    정답 없음 (0개) 선언
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setDiscoveredRects([]);
                    setDiscoverFeedback('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  초기화
                </button>
                <button
                  type="button"
                  onClick={() => setShowSolution((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5 text-sky-400" />
                  {showSolution ? '해설 숨기기' : '전체 정답 보기'}
                </button>
              </div>
            </div>
          )}

          {/* Feedback Banner */}
          {status === 'correct' && (
            <div className="flex items-center gap-2.5 text-sm text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-4 py-3">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>
                정답입니다! 이 보드에는 총 <strong className="font-metric">{activePuzzle.answerCount}</strong>개의 네모가 있습니다. 아래 해설에서 모든 구성을 확인해 보세요.
              </span>
            </div>
          )}

          {status === 'wrong' && (
            <div className="flex items-center gap-2.5 text-sm text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-4 py-3">
              <XCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>
                아쉽습니다. 입력한 값({inputValue}개)은 정답이 아닙니다. 빈 칸(0)을 포함하거나 길쭉한 네모가 빠지지 않았는지 다시 확인해 보세요.
              </span>
            </div>
          )}

          {showHint && (
            <div className="flex items-start gap-2.5 text-sm text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg px-4 py-3">
              <Lightbulb className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
              <span>{generateSmartHint(activePuzzle)}</span>
            </div>
          )}
        </div>

        {/* Visual Solution Explorer */}
        {showSolution && (
          <SolutionExplorer puzzle={activePuzzle} onOverlaysChange={setSolutionOverlays} />
        )}
      </div>

      {/* Right Sidebar: Curated Stage List & Random Generator */}
      <aside className="space-y-6">
        {/* Instant Random Puzzle Generator */}
        <div className="bg-[#171C26] border border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">무한 랜덤 문제 생성</h2>
            <Shuffle className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            난이도를 고르면 매번 새로운 격자와 타깃 조건의 검증된 문제를 즉시 생성합니다.
          </p>
          <div className="grid grid-cols-2 gap-2 pt-1">
            {(['beginner', 'intermediate', 'advanced', 'master'] as Difficulty[]).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => handleGenerateRandom(tier)}
                className="px-3 py-2 text-xs font-medium rounded-lg bg-[#0E1117] border border-slate-800 hover:border-amber-500/60 text-slate-200 transition-colors whitespace-nowrap"
              >
                {DIFFICULTY_META[tier].label} 생성
              </button>
            ))}
          </div>
        </div>

        {/* Curated Stages */}
        <div className="bg-[#171C26] border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">엄선 스테이지</h2>
            <span className="text-xs font-metric text-slate-400">
              {solvedIds.filter((id) => CURATED_PUZZLES.some((p) => p.id === id)).length} /{' '}
              {CURATED_PUZZLES.length} 완료
            </span>
          </div>

          {/* Filter Tabs */}
          <div className="flex items-center gap-1 p-1 bg-[#0E1117] rounded-lg">
            {[
              { key: 'all', label: '전체' },
              { key: 'original', label: '방송 기출' },
              { key: 'curated', label: '추가 문제' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStageFilter(tab.key as 'all' | 'original' | 'curated')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  stageFilter === tab.key
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="space-y-1.5 max-h-[460px] overflow-y-auto pr-1">
            {filteredStages.map((puzzle, idx) => {
              const isSelected = activePuzzle.id === puzzle.id;
              const isDone = solvedIds.includes(puzzle.id);
              const meta = DIFFICULTY_META[puzzle.difficulty];
              return (
                <button
                  key={puzzle.id}
                  type="button"
                  onClick={() => selectPuzzle(puzzle)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                    isSelected
                      ? 'bg-amber-500/12 border-amber-500/70 text-slate-100'
                      : 'bg-[#0E1117]/70 border-slate-800/80 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">
                      {String(idx + 1).padStart(2, '0')}. {puzzle.title}
                    </span>
                    {isDone && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-1">
                    <span className={meta.color}>{meta.label}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-metric">
                      {puzzle.grid.length}×{puzzle.grid[0].length}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>타깃 {formatTargetLabel(puzzle.target, puzzle.condition)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}
