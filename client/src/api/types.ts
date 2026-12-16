export interface User {
  id: string;
  email: string;
  timezone: string;
}

/** One entry of the server's `error.details`: which field, and what is wrong with it. */
export interface ErrorDetail {
  path: string;
  message: string;
}

export type Difficulty = "easy" | "medium" | "hard";

/** A problem in today's queue: the public problem fields without attempts, plus how overdue it is. */
export interface QueueItem {
  id: string;
  title: string;
  difficulty: Difficulty;
  topics: string[];
  nextReviewAt: string | null;
  daysOverdue: number;
}

export interface DayCount {
  date: string;
  count: number;
}

export interface Summary {
  totalProblems: number;
  totalAttempts: number;
  dueToday: number;
  overdue: number;
  currentStreak: number;
  longestStreak: number;
  attemptsLast7Days: DayCount[];
  /** A fraction from 0 to 1, or null when there are no attempts. */
  solvedAloneRate: number | null;
}

export interface TopicStat {
  topic: string;
  problems: number;
  attemptedProblems: number;
  attempts: number;
  solvedAloneRate: number | null;
  avgTimeMinutes: number | null;
  masteryPercent: number | null;
  enoughData: boolean;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput extends LoginInput {
  timezone?: string;
}
