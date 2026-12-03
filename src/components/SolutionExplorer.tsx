import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Layers, Pause, Play } from 'lucide-react';
import { getShapeBreakdown } from '../engine/puzzleSolver';
import type { Rect, SolvedPuzzle } from '../types/game';
import type { HighlightOverlay } from './NemoBoard';

interface SolutionExplorerProps {
  puzzle: SolvedPuzzle;
  onOverlaysChange: (overlays: HighlightOverlay[]) => void;
}

export function SolutionExplorer({ puzzle, onOverlaysChange }: SolutionExplorerProps) {
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [showAll, setShowAll] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const breakdown = useMemo(() => getShapeBreakdown(puzzle.solutions), [puzzle.solutions]);

  // Reset explorer state whenever puzzle changes
  useEffect(() => {
    setSelectedIndex(0);
    setShowAll(puzzle.answerCount > 0 && puzzle.answerCount <= 10);
    setIsPlaying(false);
  }, [puzzle.id, puzzle.answerCount]);

  // Push active overlays up to NemoBoard
  useEffect(() => {
    if (puzzle.answerCount === 0) {
      onOverlaysChange([]);
      return;
    }

    if (showAll) {
      // Group color index by shape so same shapes share a color just like the PDF
      const shapeColorMap = new Map<string, number>();
      breakdown.forEach((group, idx) => shapeColorMap.set(group.shape, idx));

      const allOverlays: HighlightOverlay[] = puzzle.solutions.map((rect, idx) => {
        const shape = `${rect.c2 - rect.c1 + 1}×${rect.r2 - rect.r1 + 1}`;
        const colorIdx =
          puzzle.answerCount <= 6 ? idx : (shapeColorMap.get(shape) ?? idx);
        return { rect, colorIndex: colorIdx };
      });
      onOverlaysChange(allOverlays);
    } else {
      const targetRect: Rect | undefined = puzzle.solutions[selectedIndex];
      if (targetRect) {
        onOverlaysChange([{ rect: targetRect, colorIndex: selectedIndex % 6 }]);
      } else {
        onOverlaysChange([]);
      }
    }
  }, [puzzle, selectedIndex, showAll, breakdown, onOverlaysChange]);

  // Auto step-through animation
  useEffect(() => {
    if (!isPlaying || puzzle.answerCount === 0) return;
    setShowAll(false);
    const timer = window.setInterval(() => {
      setSelectedIndex((prev) => (prev + 1) % puzzle.answerCount);
    }, 950);
    return () => window.clearInterval(timer);
  }, [isPlaying, puzzle.answerCount]);

  const handlePrev = () => {
    setIsPlaying(false);
    setShowAll(false);
    setSelectedIndex((prev) => (prev - 1 + puzzle.answerCount) % puzzle.answerCount);
  };

  const handleNext = () => {
    setIsPlaying(false);
    setShowAll(false);
    setSelectedIndex((prev) => (prev + 1) % puzzle.answerCount);
  };

  return (
    <div className="bg-[#171C26] border border-slate-800 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-100">
            정답 해설 · 총 <span className="font-metric text-amber-400">{puzzle.answerCount}</span>개
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {puzzle.answerCount === 0
              ? '구멍을 피해 조건을 만족하는 직사각형이 단 하나도 존재하지 않습니다.'
              : '항목을 클릭하거나 재생 버튼으로 보드 위 모든 정답 네모를 확인하세요.'}
          </p>
        </div>

        {puzzle.answerCount > 0 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="이전 정답"
              className="p-2 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAll(false);
                setIsPlaying((p) => !p);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? '정지' : '순차 보기'}
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="다음 정답"
              className="p-2 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setShowAll((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                showAll
                  ? 'bg-amber-500 text-slate-950'
                  : 'border border-slate-700 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              전체 보기
            </button>
          </div>
        )}
      </div>

      {/* Shape Breakdown Summary (unboxed inline typography) */}
      {breakdown.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 border-t border-slate-800 pt-3">
          <span className="text-slate-500">크기별 구성</span>
          {breakdown.map((group) => (
            <span key={group.shape} className="font-metric text-slate-300">
              {group.shape} <span className="text-amber-400">{group.count}개</span>
            </span>
          ))}
        </div>
      )}

      {/* Clickable Rectangle List */}
      {puzzle.answerCount > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-1">
          {puzzle.solutions.map((rect, idx) => {
            const isSelected = !showAll && selectedIndex === idx;
            const w = rect.c2 - rect.c1 + 1;
            const h = rect.r2 - rect.r1 + 1;
            return (
              <button
                key={`${rect.r1}-${rect.c1}-${rect.r2}-${rect.c2}`}
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setShowAll(false);
                  setSelectedIndex(idx);
                }}
                className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors ${
                  isSelected
                    ? 'bg-amber-500/15 border-amber-500 text-amber-200'
                    : 'bg-[#0E1117] border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-metric font-semibold">#{idx + 1}</span>
                  <span className="font-metric text-slate-400">{w}×{h}</span>
                </div>
                <div className="text-[11px] text-slate-500 font-metric mt-0.5">
                  ({rect.r1 + 1},{rect.c1 + 1})→({rect.r2 + 1},{rect.c2 + 1}) · 합 {rect.sum}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
