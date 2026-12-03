export type CellValue = number | null; // null = missing/hole cell, 0 = empty cell, >0 = numbered cell

export type TargetCondition = 'exact' | 'atLeast';

export type Difficulty = 'beginner' | 'intermediate' | 'advanced' | 'master';

export type QuizMode = 'speed' | 'timeAttack' | 'survival';

export type ActiveTab = 'practice' | 'quiz' | 'ranking' | 'rules';

export interface Rect {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
  sum: number;
}

export interface PuzzleDefinition {
  id: string;
  title: string;
  subtitle: string;
  difficulty: Difficulty;
  grid: CellValue[][];
  target: number;
  condition: TargetCondition;
  source?: 'original' | 'curated' | 'generated';
  hintText?: string;
}

export interface SolvedPuzzle extends PuzzleDefinition {
  solutions: Rect[];
  answerCount: number;
}

export interface QuizQuestionRecord {
  puzzle: SolvedPuzzle;
  userAnswer: number | null;
  isCorrect: boolean;
  attemptsUsed: number;
  usedHint: boolean;
  timeMs: number;
  pointsEarned: number;
}

export interface QuizRunSummary {
  mode: QuizMode;
  score: number;
  solvedCount: number;
  totalQuestions: number;
  accuracy: number;
  elapsedMs: number;
  maxStreak: number;
  records: QuizQuestionRecord[];
}

export interface LeaderboardEntry {
  id: string;
  uid: string;
  nickname: string;
  mode: QuizMode;
  score: number;
  solvedCount: number;
  accuracy: number;
  elapsedMs: number;
  isPublic: true;
  createdAt?: { seconds: number; nanoseconds: number } | null;
  updatedAt?: { seconds: number; nanoseconds: number } | null;
}

export interface UserProfile {
  uid: string;
  nickname: string;
  bestSpeedScore: number;
  bestTimeAttackScore: number;
  bestSurvivalScore: number;
  totalSolved: number;
  createdAt?: { seconds: number; nanoseconds: number } | null;
  updatedAt?: { seconds: number; nanoseconds: number } | null;
}

export interface UserRunRecord {
  id: string;
  uid: string;
  mode: QuizMode;
  score: number;
  solvedCount: number;
  accuracy: number;
  elapsedMs: number;
  createdAt?: { seconds: number; nanoseconds: number } | null;
}
