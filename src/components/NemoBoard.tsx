import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { evaluateRect, formatTargetLabel } from '../engine/puzzleSolver';
import type { CellValue, Rect, TargetCondition } from '../types/game';
import { soundEngine } from '../utils/sound';

const OVERLAY_PALETTE = [
  { border: '#F59E0B', fill: 'rgba(245, 158, 11, 0.22)' }, // Amber
  { border: '#0EA5E9', fill: 'rgba(14, 165, 233, 0.20)' }, // Sky
  { border: '#F43F5E', fill: 'rgba(244, 63, 94, 0.20)' },  // Rose
  { border: '#10B981', fill: 'rgba(16, 185, 129, 0.20)' }, // Emerald
  { border: '#A855F7', fill: 'rgba(168, 85, 247, 0.20)' }, // Violet
  { border: '#06B6D4', fill: 'rgba(6, 182, 212, 0.20)' },  // Cyan
];

export interface HighlightOverlay {
  rect: Rect;
  colorIndex?: number;
  label?: string;
}

interface NemoBoardProps {
  grid: CellValue[][];
  target: number;
  condition: TargetCondition;
  /** Highlighted rectangles (e.g. solution step-through or discovered rects) */
  overlays?: HighlightOverlay[];
  /** Allow drag selection on the board */
  interactive?: boolean;
  /** Show live sum while dragging (true in Practice / Discovery, false in Quiz Mode) */
  showDragSum?: boolean;
  /** Callback fired when user finishes a valid drag rectangle */
  onRectSelect?: (rect: Rect, hasHole: boolean) => void;
  /** Optional compact sizing for review modals */
  compact?: boolean;
}

export function NemoBoard({
  grid,
  target,
  condition,
  overlays = [],
  interactive = true,
  showDragSum = true,
  onRectSelect,
  compact = false,
}: NemoBoardProps) {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;

  const [dragStart, setDragStart] = useState<{ r: number; c: number } | null>(null);
  const [dragEnd, setDragEnd] = useState<{ r: number; c: number } | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  // Calculate crisp, generous tile pixel size so 3x2 up to 8x9 fits comfortably
  const tileSize = useMemo(() => {
    const maxDim = Math.max(rows, cols);
    if (compact) {
      if (maxDim >= 8) return 32;
      if (maxDim >= 6) return 38;
      return 46;
    }
    if (maxDim >= 9) return 46;
    if (maxDim >= 8) return 48;
    if (maxDim >= 6) return 56;
    if (maxDim >= 5) return 62;
    if (maxDim >= 4) return 68;
    return 78;
  }, [rows, cols, compact]);

  const fontSizeClass = useMemo(() => {
    if (tileSize <= 36) return 'text-sm';
    if (tileSize <= 48) return 'text-xl';
    if (tileSize <= 58) return 'text-2xl';
    return 'text-3xl';
  }, [tileSize]);

  const activeDragEval = useMemo(() => {
    if (!dragStart || !dragEnd) return null;
    return evaluateRect(grid, dragStart.r, dragStart.c, dragEnd.r, dragEnd.c);
  }, [grid, dragStart, dragEnd]);

  const finishDrag = useCallback(() => {
    if (dragStart && dragEnd && onRectSelect) {
      const evaluated = evaluateRect(grid, dragStart.r, dragStart.c, dragEnd.r, dragEnd.c);
      onRectSelect(evaluated.rect, evaluated.hasHole);
    }
    setDragStart(null);
    setDragEnd(null);
  }, [dragStart, dragEnd, grid, onRectSelect]);

  useEffect(() => {
    if (!dragStart) return;
    const handlePointerUp = () => finishDrag();
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [dragStart, finishDrag]);

  const getCellFromPoint = (clientX: number, clientY: number): { r: number; c: number } | null => {
    const el = gridRef.current;
    if (!el) return null;
    const bounds = el.getBoundingClientRect();
    const x = clientX - bounds.left;
    const y = clientY - bounds.top;
    if (x < 0 || y < 0 || x >= bounds.width || y >= bounds.height) return null;
    const c = Math.min(cols - 1, Math.max(0, Math.floor(x / (bounds.width / cols))));
    const r = Math.min(rows - 1, Math.max(0, Math.floor(y / (bounds.height / rows))));
    return { r, c };
  };

  const handlePointerDown = (r: number, c: number, e: React.PointerEvent) => {
    if (!interactive) return;
    if (grid[r][c] === null) return;
    e.preventDefault();
    soundEngine.playTileTick();
    setDragStart({ r, c });
    setDragEnd({ r, c });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragStart) return;
    const cell = getCellFromPoint(e.clientX, e.clientY);
    if (cell && (cell.r !== dragEnd?.r || cell.c !== dragEnd?.c)) {
      soundEngine.playTileTick();
      setDragEnd(cell);
    }
  };

  const isTargetMet = useMemo(() => {
    if (!activeDragEval || activeDragEval.hasHole) return false;
    return condition === 'exact'
      ? activeDragEval.sum === target
      : activeDragEval.sum >= target;
  }, [activeDragEval, condition, target]);

  return (
    <div className="flex flex-col items-center gap-4 w-full select-none">
      {/* Tactile Architectural Stone Frame (faithful to PDF board aesthetic) */}
      <div className="board-stone rounded-xl p-5 sm:p-7 shadow-[0_18px_48px_rgba(0,0,0,0.45)] border border-slate-400/40 max-w-full overflow-x-auto">
        <div className="flex flex-col lg:flex-row items-center justify-center gap-6 lg:gap-8">
          {/* Grid Container */}
          <div
            ref={gridRef}
            onPointerMove={handlePointerMove}
            className="relative touch-none"
            style={{
              width: cols * tileSize,
              height: rows * tileSize,
            }}
          >
            <div
              className="grid"
              style={{
                gridTemplateColumns: `repeat(${cols}, ${tileSize}px)`,
                gridTemplateRows: `repeat(${rows}, ${tileSize}px)`,
              }}
            >
              {grid.map((row, r) =>
                row.map((val, c) => {
                  if (val === null) {
                    return (
                      <div
                        key={`${r}-${c}`}
                        aria-hidden="true"
                        className="pointer-events-none"
                        style={{ width: tileSize, height: tileSize }}
                      />
                    );
                  }

                  const hasTopNeighbor = r > 0 && grid[r - 1][c] !== null;
                  const hasLeftNeighbor = c > 0 && grid[r][c - 1] !== null;

                  return (
                    <div
                      key={`${r}-${c}`}
                      role={interactive ? 'button' : undefined}
                      tabIndex={interactive ? 0 : undefined}
                      aria-label={`${r + 1}행 ${c + 1}열 ${val === 0 ? '빈 칸' : `숫자 ${val}`}`}
                      onPointerDown={(e) => handlePointerDown(r, c, e)}
                      className={`tile-ivory flex items-center justify-center border-slate-900 text-slate-950 font-numeral font-bold transition-colors duration-100 ${fontSizeClass} ${
                        interactive ? 'cursor-crosshair hover:brightness-95' : ''
                      }`}
                      style={{
                        width: tileSize,
                        height: tileSize,
                        borderTopWidth: hasTopNeighbor ? 1 : 2.5,
                        borderLeftWidth: hasLeftNeighbor ? 1 : 2.5,
                        borderRightWidth: c === cols - 1 || grid[r][c + 1] === null ? 2.5 : 1,
                        borderBottomWidth: r === rows - 1 || grid[r + 1]?.[c] === null ? 2.5 : 1,
                      }}
                    >
                      {val > 0 ? val : ''}
                    </div>
                  );
                })
              )}
            </div>

            {/* Solution / Discovered Overlays */}
            {overlays.map((item, idx) => {
              const palette = OVERLAY_PALETTE[(item.colorIndex ?? idx) % OVERLAY_PALETTE.length];
              const top = item.rect.r1 * tileSize;
              const left = item.rect.c1 * tileSize;
              const width = (item.rect.c2 - item.rect.c1 + 1) * tileSize;
              const height = (item.rect.r2 - item.rect.r1 + 1) * tileSize;

              return (
                <div
                  key={`ov-${item.rect.r1}-${item.rect.c1}-${item.rect.r2}-${item.rect.c2}-${idx}`}
                  className="pointer-events-none absolute transition-opacity duration-150"
                  style={{
                    top: top + 2,
                    left: left + 2,
                    width: width - 4,
                    height: height - 4,
                    border: `3.5px solid ${palette.border}`,
                    backgroundColor: palette.fill,
                    boxShadow: `0 0 0 1px rgba(15,23,42,0.25)`,
                    zIndex: 10 + (idx % 10),
                  }}
                />
              );
            })}

            {/* Live Drag Selection Box */}
            {activeDragEval && (
              <div
                className="pointer-events-none absolute transition-transform duration-75"
                style={{
                  top: activeDragEval.rect.r1 * tileSize + 1,
                  left: activeDragEval.rect.c1 * tileSize + 1,
                  width: (activeDragEval.rect.c2 - activeDragEval.rect.c1 + 1) * tileSize - 2,
                  height: (activeDragEval.rect.r2 - activeDragEval.rect.r1 + 1) * tileSize - 2,
                  border: activeDragEval.hasHole
                    ? '3px dashed #EF4444'
                    : showDragSum && isTargetMet
                      ? '3.5px solid #10B981'
                      : '3px solid #F59E0B',
                  backgroundColor: activeDragEval.hasHole
                    ? 'rgba(239, 68, 68, 0.16)'
                    : showDragSum && isTargetMet
                      ? 'rgba(16, 185, 129, 0.22)'
                      : 'rgba(245, 158, 11, 0.18)',
                  zIndex: 30,
                }}
              />
            )}
          </div>

          {/* Target Plaque (signature visual anchor from PDF Page 5) */}
          <div className="shrink-0 flex flex-row lg:flex-col items-center justify-center">
            <div className="w-32 sm:w-36 rounded-md overflow-hidden shadow-[0_10px_24px_rgba(15,23,42,0.38)] border border-slate-700/80">
              <div className="bg-[#1E2438] px-3 py-2 text-center border-b border-slate-700/70">
                <span className="text-[11px] font-semibold tracking-[0.2em] text-slate-200 uppercase">
                  TARGET
                </span>
              </div>
              <div className="bg-[#3E455C] px-4 py-4 text-center">
                <div className="font-numeral font-bold text-white text-4xl leading-none">
                  {target}
                </div>
                {condition === 'atLeast' && (
                  <div className="mt-1.5 text-xs font-semibold text-amber-300 tracking-wide">
                    이상 ({target}+)
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Quiet, Unboxed Drag Readout Bar */}
      {interactive && (
        <div className="min-h-6 flex items-center justify-center gap-3 text-xs text-slate-400">
          {activeDragEval ? (
            activeDragEval.hasHole ? (
              <span className="text-rose-400 font-medium">
                빈 공간(구멍)이 포함되어 직사각형이 성립하지 않습니다
              </span>
            ) : (
              <>
                <span className="font-metric text-slate-300">
                  {activeDragEval.rect.c2 - activeDragEval.rect.c1 + 1}×
                  {activeDragEval.rect.r2 - activeDragEval.rect.r1 + 1} 영역
                </span>
                {showDragSum && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-metric font-semibold ${
                        isTargetMet ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      합계 {activeDragEval.sum}
                      {isTargetMet ? ` (타깃 ${formatTargetLabel(target, condition)} 일치!)` : ''}
                    </span>
                  </>
                )}
              </>
            )
          ) : (
            <span>
              {showDragSum
                ? '격자 위를 드래그해 직사각형의 합을 직접 확인해 보세요'
                : '격자 위를 드래그해 영역을 표시하며 개수를 세어 보세요'}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
