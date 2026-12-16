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

export type Platform = "leetcode" | "codeforces" | "hackerrank" | "geeksforgeeks" | "codechef" | "other";
export type Outcome = "solved_alone" | "solved_with_hints" | "failed";

export interface Attempt {
  attemptedAt: string;
  outcome: Outcome;
  timeMinutes: number;
  confidence: number;
  note?: string;
  quality: number;
}

export interface Problem {
  id: string;
  title: string;
  url?: string;
  platform: Platform;
  difficulty: Difficulty;
  topics: string[];
  notes?: string;
  ease: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: string | null;
  lastReviewedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProblemDetail extends Problem {
  /** Newest first. */
  attempts: Attempt[];
}

export interface ProblemListItem extends Problem {
  attemptCount: number;
  lastAttemptedAt: string | null;
}

export interface ProblemPage {
  items: ProblemListItem[];
  page: number;
  pageSize: number;
  total: number;
}

export interface AttemptInput {
  outcome: Outcome;
  timeMinutes: number;
  confidence: number;
  note?: string;
}

export interface ProblemInput {
  title: string;
  url?: string;
  platform: Platform;
  difficulty: Difficulty;
  topics: string[];
  notes?: string;
  firstAttempt?: AttemptInput;
}

export interface ProblemFilters {
  page: number;
  topic: string;
  difficulty: string;
  platform: string;
  q: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput extends LoginInput {
  timezone?: string;
}
