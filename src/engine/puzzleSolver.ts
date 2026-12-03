import type { CellValue, PuzzleDefinition, Rect, SolvedPuzzle, TargetCondition } from '../types/game';

/**
 * Exact solver for "네모 세기" (Counting Rectangles).
 * Finds every axis-aligned sub-rectangle (r1..r2, c1..c2) containing zero holes (null)
 * whose sum satisfies the puzzle's target condition ('exact' or 'atLeast').
 * Runs in O(R^2 * C^2) using 2D prefix sums for values and holes.
 */
export function solveGrid(
  grid: CellValue[][],
  target: number,
  condition: TargetCondition = 'exact'
): Rect[] {
  const rows = grid.length;
  if (rows === 0) return [];
  const cols = grid[0].length;
  if (cols === 0) return [];

  const sumPrefix: number[][] = Array.from({ length: rows + 1 }, () =>
    new Array(cols + 1).fill(0)
  );
  const holePrefix: number[][] = Array.from({ length: rows + 1 }, () =>
    new Array(cols + 1).fill(0)
  );

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = grid[r][c];
      const val = cell === null ? 0 : cell;
      const hole = cell === null ? 1 : 0;

      sumPrefix[r + 1][c + 1] =
        val + sumPrefix[r][c + 1] + sumPrefix[r + 1][c] - sumPrefix[r][c];
      holePrefix[r + 1][c + 1] =
        hole + holePrefix[r][c + 1] + holePrefix[r + 1][c] - holePrefix[r][c];
    }
  }

  const solutions: Rect[] = [];

  for (let r1 = 0; r1 < rows; r1++) {
    for (let r2 = r1; r2 < rows; r2++) {
      for (let c1 = 0; c1 < cols; c1++) {
        for (let c2 = c1; c2 < cols; c2++) {
          const holes =
            holePrefix[r2 + 1][c2 + 1] -
            holePrefix[r1][c2 + 1] -
            holePrefix[r2 + 1][c1] +
            holePrefix[r1][c1];

          if (holes > 0) continue;

          const sum =
            sumPrefix[r2 + 1][c2 + 1] -
            sumPrefix[r1][c2 + 1] -
            sumPrefix[r2 + 1][c1] +
            sumPrefix[r1][c1];

          const isMatch = condition === 'exact' ? sum === target : sum >= target;
          if (isMatch) {
            solutions.push({ r1, c1, r2, c2, sum });
          }
        }
      }
    }
  }

  return solutions;
}

export function solvePuzzle(puzzle: PuzzleDefinition): SolvedPuzzle {
  const solutions = solveGrid(puzzle.grid, puzzle.target, puzzle.condition);
  return {
    ...puzzle,
    solutions,
    answerCount: solutions.length,
  };
}

/**
 * Evaluates a user-dragged rectangle on the grid.
 */
export function evaluateRect(
  grid: CellValue[][],
  r1: number,
  c1: number,
  r2: number,
  c2: number
): { valid: boolean; hasHole: boolean; sum: number; rect: Rect } {
  const top = Math.min(r1, r2);
  const bottom = Math.max(r1, r2);
  const left = Math.min(c1, c2);
  const right = Math.max(c1, c2);

  let sum = 0;
  let hasHole = false;

  for (let r = top; r <= bottom; r++) {
    for (let c = left; c <= right; c++) {
      const cell = grid[r]?.[c];
      if (cell === null || cell === undefined) {
        hasHole = true;
      } else {
        sum += cell;
      }
    }
  }

  return {
    valid: !hasHole,
    hasHole,
    sum,
    rect: { r1: top, c1: left, r2: bottom, c2: right, sum },
  };
}

export function rectKey(rect: Pick<Rect, 'r1' | 'c1' | 'r2' | 'c2'>): string {
  return `${rect.r1},${rect.c1},${rect.r2},${rect.c2}`;
}

export function formatTargetLabel(target: number, condition: TargetCondition): string {
  return condition === 'exact' ? `${target}` : `${target} 이상`;
}

export function getShapeBreakdown(solutions: Rect[]): Array<{ shape: string; count: number; rects: Rect[] }> {
  const map = new Map<string, Rect[]>();
  for (const rect of solutions) {
    const h = rect.r2 - rect.r1 + 1;
    const w = rect.c2 - rect.c1 + 1;
    const key = `${w}×${h}`;
    const list = map.get(key) ?? [];
    list.push(rect);
    map.set(key, list);
  }
  return Array.from(map.entries())
    .map(([shape, rects]) => ({ shape, count: rects.length, rects }))
    .sort((a, b) => b.count - a.count);
}

/**
 * Generates an insightful hint for the current puzzle without giving away the final count directly.
 */
export function generateSmartHint(puzzle: SolvedPuzzle): string {
  if (puzzle.hintText) {
    return puzzle.hintText;
  }
  if (puzzle.answerCount === 0) {
    return '함정 문제일 수 있습니다! 빈 공간(구멍) 때문에 타깃 조건을 만족하는 온전한 직사각형이 존재하는지 꼼꼼히 확인하세요.';
  }
  const breakdown = getShapeBreakdown(puzzle.solutions);
  const topGroup = breakdown[0];
  if (breakdown.length === 1) {
    return `정답이 되는 네모는 모두 가로×세로 ${topGroup.shape} 크기입니다.`;
  }
  const hasBlank = puzzle.grid.some((row) => row.some((cell) => cell === 0));
  if (hasBlank) {
    return `빈 칸(0)을 포함해 확장되는 네모를 놓치기 쉽습니다. 가장 많이 등장하는 크기는 ${topGroup.shape} (${topGroup.count}개)입니다.`;
  }
  return `총 ${breakdown.length}가지 모양의 네모가 존재하며, 그중 ${topGroup.shape} 크기가 ${topGroup.count}개입니다.`;
}
