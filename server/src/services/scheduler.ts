import { DateTime } from "luxon";
import type { DIFFICULTIES, OUTCOMES } from "../models/Problem";

type Outcome = (typeof OUTCOMES)[number];
type Difficulty = (typeof DIFFICULTIES)[number];

export interface ScheduleState {
  ease: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: Date | null;
  lastReviewedAt: Date | null;
}

export interface ScheduleAttempt {
  outcome: Outcome;
  timeMinutes: number;
  confidence: number;
  attemptedAt: Date;
  difficulty: Difficulty;
}

export interface ScheduleResult {
  ease: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: Date | null;
  lastReviewedAt: Date | null;
  quality: number;
}

type Schedule = Pick<ScheduleResult, "ease" | "intervalDays" | "repetitions">;

const BASE_QUALITY: Record<Outcome, number> = { solved_alone: 5, solved_with_hints: 3, failed: 1 };
const TIME_TARGET_MINUTES: Record<Difficulty, number> = { easy: 15, medium: 30, hard: 60 };
const MAX_LOW_CONFIDENCE = 3;
const MIN_QUALITY = 0;
const MAX_QUALITY = 5;
const PASSING_QUALITY = 3;
const MIN_EASE_X100 = 130;
const FIRST_INTERVAL_DAYS = 1;
const SECOND_INTERVAL_DAYS = 6;

function quality(attempt: ScheduleAttempt): number {
  let score = BASE_QUALITY[attempt.outcome];
  if (attempt.confidence <= MAX_LOW_CONFIDENCE) score -= 1;
  if (attempt.timeMinutes > TIME_TARGET_MINUTES[attempt.difficulty]) score -= 1;
  return Math.min(MAX_QUALITY, Math.max(MIN_QUALITY, score));
}

function startOfLocalDay(date: Date, timezone: string): DateTime {
  return DateTime.fromJSDate(date, { zone: timezone }).startOf("day");
}

/** A scheduled review is the first attempt, or one on or after the local date it was due. Otherwise it is extra practice. */
function isScheduledReview(state: ScheduleState, attemptedAt: Date, timezone: string): boolean {
  if (state.nextReviewAt === null) return true;
  const attemptDay = startOfLocalDay(attemptedAt, timezone).toMillis();
  const dueDay = startOfLocalDay(state.nextReviewAt, timezone).toMillis();
  return attemptDay >= dueDay;
}

// All in hundredths so the ease and interval maths never touches floating point.
function nextEaseX100(easeX100: number, q: number): number {
  const shortfall = 5 - q;
  const change = 10 - shortfall * (8 + shortfall * 2);
  return Math.max(MIN_EASE_X100, easeX100 + change);
}

function nextIntervalDays(previousIntervalDays: number, easeX100: number, repetitions: number): number {
  if (repetitions === 1) return FIRST_INTERVAL_DAYS;
  if (repetitions === 2) return SECOND_INTERVAL_DAYS;
  return Math.floor((previousIntervalDays * easeX100 + 50) / 100);
}

function applySchedule(state: ScheduleState, q: number): Schedule {
  if (q < PASSING_QUALITY) return { ease: state.ease, intervalDays: FIRST_INTERVAL_DAYS, repetitions: 0 };

  const repetitions = state.repetitions + 1;
  const easeBeforeX100 = Math.round(state.ease * 100);
  return {
    ease: nextEaseX100(easeBeforeX100, q) / 100,
    intervalDays: nextIntervalDays(state.intervalDays, easeBeforeX100, repetitions),
    repetitions,
  };
}

/** Start of the attempt's local day, plus calendar days (not 24 hour blocks) in the user's timezone. */
function nextReviewDate(attemptedAt: Date, intervalDays: number, timezone: string): Date {
  return startOfLocalDay(attemptedAt, timezone).plus({ days: intervalDays }).toJSDate();
}

export function nextSchedule(state: ScheduleState, attempt: ScheduleAttempt, timezone: string): ScheduleResult {
  const q = quality(attempt);

  const isExtraPractice = !isScheduledReview(state, attempt.attemptedAt, timezone);
  if (isExtraPractice && q >= PASSING_QUALITY) {
    return {
      ease: state.ease,
      intervalDays: state.intervalDays,
      repetitions: state.repetitions,
      nextReviewAt: state.nextReviewAt,
      lastReviewedAt: state.lastReviewedAt,
      quality: q,
    };
  }

  const schedule = applySchedule(state, q);
  return {
    ...schedule,
    nextReviewAt: nextReviewDate(attempt.attemptedAt, schedule.intervalDays, timezone),
    lastReviewedAt: attempt.attemptedAt,
    quality: q,
  };
}
