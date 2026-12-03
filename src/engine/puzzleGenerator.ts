import type { CellValue, Difficulty, PuzzleDefinition, SolvedPuzzle, TargetCondition } from '../types/game';
import { CURATED_PUZZLES } from './curatedPuzzles';
import { solvePuzzle } from './puzzleSolver';

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

type ShapeTemplate = 'full' | 'cornerCut' | 'centerHole' | 'lShape' | 'eShape' | 'scatteredHoles';

function createMask(rows: number, cols: number, template: ShapeTemplate): boolean[][] {
  const mask = Array.from({ length: rows }, () => new Array<boolean>(cols).fill(true));

  if (template === 'cornerCut' && rows >= 4 && cols >= 4) {
    mask[0][0] = false;
    mask[0][cols - 1] = false;
    mask[rows - 1][0] = false;
    mask[rows - 1][cols - 1] = false;
  } else if (template === 'centerHole' && rows >= 4 && cols >= 4) {
    const r = Math.floor(rows / 2);
    const c = Math.floor(cols / 2);
    mask[r][c] = false;
    if (rows >= 5 && cols >= 5) {
      mask[r - 1][c] = false;
    }
  } else if (template === 'lShape' && rows >= 4 && cols >= 4) {
    const cutR = Math.floor(rows / 2);
    const cutC = Math.floor(cols / 2);
    const flip = Math.random() > 0.5;
    for (let r = 0; r < cutR; r++) {
      for (let c = 0; c < cutC; c++) {
        if (flip) {
          mask[rows - 1 - r][c] = false;
        } else {
          mask[r][cols - 1 - c] = false;
        }
      }
    }
  } else if (template === 'eShape' && rows === 5 && cols >= 5) {
    for (let c = 1; c < cols; c++) {
      mask[1][c] = false;
      mask[3][c] = false;
    }
  } else if (template === 'scatteredHoles') {
    const holeCount = Math.max(2, Math.floor((rows * cols) * 0.14));
    for (let i = 0; i < holeCount; i++) {
      mask[randInt(0, rows - 1)][randInt(0, cols - 1)] = false;
    }
  }

  return mask;
}

const ARCHETYPE_TITLES: Record<Difficulty, string[]> = {
  beginner: ['기본 합산 격자', '빈 칸의 확장', '숫자 쌍 탐색', '초급 사각형 훈련'],
  intermediate: ['균형 격자 분석', '구멍 우회 계산', '복합 직사각형', '중급 타깃 퍼즐'],
  advanced: ['비정형 보드 추리', '조건부 타깃 탐사', '다중 영역 분리', '고급 네모 해부'],
  master: ['마스터 장벽 돌파', '고밀도 숫자 미로', '극한 조합 추리', '최상급 격자 검증'],
};

/**
 * Generates a verified random puzzle calibrated to the requested difficulty.
 * Guarantees answer counts stay within a fair, human-countable sweet spot.
 */
export function generateRandomPuzzle(difficulty: Difficulty, seedLabel?: string): SolvedPuzzle {
  const configs: Record<
    Difficulty,
    {
      rowsRange: [number, number];
      colsRange: [number, number];
      templates: ShapeTemplate[];
      numPool: number[];
      blankChance: number;
      minAns: number;
      maxAns: number;
      atLeastChance: number;
    }
  > = {
    beginner: {
      rowsRange: [3, 3],
      colsRange: [3, 4],
      templates: ['full'],
      numPool: [2, 3, 4, 5, 6, 8],
      blankChance: 0.48,
      minAns: 2,
      maxAns: 12,
      atLeastChance: 0,
    },
    intermediate: {
      rowsRange: [3, 4],
      colsRange: [4, 5],
      templates: ['full', 'lShape', 'cornerCut'],
      numPool: [1, 2, 3, 4, 5, 6, 7],
      blankChance: 0.35,
      minAns: 3,
      maxAns: 16,
      atLeastChance: 0.15,
    },
    advanced: {
      rowsRange: [4, 5],
      colsRange: [5, 6],
      templates: ['full', 'centerHole', 'lShape', 'eShape', 'scatteredHoles'],
      numPool: [1, 2, 3, 4, 5, 6, 8, 9],
      blankChance: 0.32,
      minAns: 3,
      maxAns: 20,
      atLeastChance: 0.25,
    },
    master: {
      rowsRange: [5, 6],
      colsRange: [6, 7],
      templates: ['full', 'centerHole', 'scatteredHoles', 'cornerCut'],
      numPool: [1, 2, 3, 4, 5, 7, 8, 9],
      blankChance: 0.42,
      minAns: 2,
      maxAns: 18,
      atLeastChance: 0.25,
    },
  };

  const cfg = configs[difficulty];

  for (let attempt = 0; attempt < 90; attempt++) {
    const template = pick(cfg.templates);
    const rows = template === 'eShape' ? 5 : randInt(cfg.rowsRange[0], cfg.rowsRange[1]);
    const cols = randInt(cfg.colsRange[0], cfg.colsRange[1]);
    const mask = createMask(rows, cols, template);

    const grid: CellValue[][] = Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => {
        if (!mask[r][c]) return null;
        if (Math.random() < cfg.blankChance) return 0;
        return pick(cfg.numPool);
      })
    );

    const condition: TargetCondition = Math.random() < cfg.atLeastChance ? 'atLeast' : 'exact';

    // Sample candidate targets based on non-zero numbers on the board
    const nonZeroVals = grid.flat().filter((v): v is number => v !== null && v > 0);
    if (nonZeroVals.length < 3) continue;

    const avgVal = nonZeroVals.reduce((a, b) => a + b, 0) / nonZeroVals.length;
    const candidateTargets =
      condition === 'exact'
        ? [
            Math.round(avgVal * 2),
            Math.round(avgVal * 2.5),
            Math.round(avgVal * 3),
            Math.max(4, Math.round(avgVal * 1.5)),
          ]
        : [
            Math.round(avgVal * 3.5),
            Math.round(avgVal * 4.2),
            Math.round(avgVal * 5),
          ];

    for (const target of candidateTargets) {
      if (target < 4 || target > 35) continue;
      const candidate: PuzzleDefinition = {
        id: `gen-${difficulty}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: seedLabel ?? pick(ARCHETYPE_TITLES[difficulty]),
        subtitle:
          condition === 'atLeast'
            ? `합이 ${target} 이상이 되는 온전한 네모 찾기`
            : `${rows}×${cols} 격자에서 합 ${target} 만들기`,
        difficulty,
        source: 'generated',
        grid,
        target,
        condition,
      };

      const solved = solvePuzzle(candidate);
      if (solved.answerCount >= cfg.minAns && solved.answerCount <= cfg.maxAns) {
        return solved;
      }
    }
  }

  // Fallback to a curated puzzle of matching difficulty if generation hits edge case
  const matching = CURATED_PUZZLES.filter((p) => p.difficulty === difficulty);
  return pick(matching.length > 0 ? matching : CURATED_PUZZLES);
}

/**
 * Builds a curated + procedural mix of 5 progressive puzzles for Speed Quiz.
 */
export function buildSpeedQuizDeck(): SolvedPuzzle[] {
  const tiers: Difficulty[] = ['beginner', 'intermediate', 'intermediate', 'advanced', 'master'];
  const usedIds = new Set<string>();

  return tiers.map((tier, idx) => {
    // Mix ~40% curated iconic puzzles and ~60% fresh generated puzzles for replayability
    const curatedPool = CURATED_PUZZLES.filter(
      (p) => p.difficulty === tier && !usedIds.has(p.id)
    );
    if (curatedPool.length > 0 && Math.random() < 0.45) {
      const chosen = pick(curatedPool);
      usedIds.add(chosen.id);
      return {
        ...chosen,
        id: `${chosen.id}-q${idx + 1}`,
      };
    }
    return generateRandomPuzzle(tier, `라운드 ${idx + 1} · ${ARCHETYPE_TITLES[tier][idx % 4]}`);
  });
}

/**
 * Generates the next escalating puzzle for Time Attack or Survival modes.
 */
export function generateEscalatingPuzzle(roundIndex: number): SolvedPuzzle {
  let difficulty: Difficulty = 'beginner';
  if (roundIndex >= 8) {
    difficulty = 'master';
  } else if (roundIndex >= 5) {
    difficulty = 'advanced';
  } else if (roundIndex >= 2) {
    difficulty = 'intermediate';
  }
  return generateRandomPuzzle(difficulty, `스테이지 ${roundIndex + 1}`);
}
