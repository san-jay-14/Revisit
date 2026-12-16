import { describe, it, expect } from "vitest";
import { nextSchedule } from "../services/scheduler";

// Scheduler test table. Written BEFORE the implementation.
// Rule reference: docs/SPEC.md, "Scheduler" section.
// Dates are ISO strings so each row is readable. Zone defaults to Asia/Kolkata (UTC+05:30, no DST).
//
// NOTE: the expected values in this table were drafted in a Claude chat from the spec and
// cross-checked with an independent reference calculation. Recompute them yourself before relying on them.

type Outcome = "solved_alone" | "solved_with_hints" | "failed";
type Difficulty = "easy" | "medium" | "hard";

interface Row {
  name: string;
  timezone: string;
  state: {
    ease: number;
    intervalDays: number;
    repetitions: number;
    nextReviewAt: string | null;
    lastReviewedAt: string | null;
  };
  attempt: {
    outcome: Outcome;
    timeMinutes: number;
    confidence: number;
    difficulty: Difficulty;
    attemptedAt: string;
  };
  expected: {
    quality: number;
    ease: number;
    intervalDays: number;
    repetitions: number;
    nextReviewAt: string;
    lastReviewedAt: string;
  };
}

const rows: Row[] = [
  {
    name: "A: first attempt, solved alone, confident, within time",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: null,
      lastReviewedAt: null,
    },
    attempt: {
      outcome: "solved_alone",
      timeMinutes: 10,
      confidence: 5,
      difficulty: "easy",
      attemptedAt: "2026-12-16T10:00:00+05:30",
    },
    expected: {
      quality: 5,
      ease: 2.6,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: "2026-12-17T00:00:00+05:30",
      lastReviewedAt: "2026-12-16T10:00:00+05:30",
    },
  },
  {
    name: "B: second consecutive pass, reviewed on the due date",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.6,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: "2026-12-17T00:00:00+05:30",
      lastReviewedAt: "2026-12-16T10:00:00+05:30",
    },
    attempt: {
      outcome: "solved_alone",
      timeMinutes: 10,
      confidence: 5,
      difficulty: "easy",
      attemptedAt: "2026-12-17T09:00:00+05:30",
    },
    expected: {
      quality: 5,
      ease: 2.7,
      intervalDays: 6,
      repetitions: 2,
      nextReviewAt: "2026-12-23T00:00:00+05:30",
      lastReviewedAt: "2026-12-17T09:00:00+05:30",
    },
  },
  {
    name: "C: third pass multiplies by the ease from before the update",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.7,
      intervalDays: 6,
      repetitions: 2,
      nextReviewAt: "2026-12-23T00:00:00+05:30",
      lastReviewedAt: "2026-12-17T09:00:00+05:30",
    },
    attempt: {
      outcome: "solved_alone",
      timeMinutes: 10,
      confidence: 4,
      difficulty: "easy",
      attemptedAt: "2026-12-23T08:00:00+05:30",
    },
    expected: {
      quality: 5,
      ease: 2.8,
      intervalDays: 16,
      repetitions: 3,
      nextReviewAt: "2027-01-08T00:00:00+05:30",
      lastReviewedAt: "2026-12-23T08:00:00+05:30",
    },
  },
  {
    name: "D: failure after a long streak resets, ease unchanged",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.8,
      intervalDays: 16,
      repetitions: 3,
      nextReviewAt: "2027-01-08T00:00:00+05:30",
      lastReviewedAt: "2026-12-23T08:00:00+05:30",
    },
    attempt: {
      outcome: "failed",
      timeMinutes: 10,
      confidence: 4,
      difficulty: "easy",
      attemptedAt: "2027-01-08T10:00:00+05:30",
    },
    expected: {
      quality: 1,
      ease: 2.8,
      intervalDays: 1,
      repetitions: 0,
      nextReviewAt: "2027-01-09T00:00:00+05:30",
      lastReviewedAt: "2027-01-08T10:00:00+05:30",
    },
  },
  {
    name: "E: first attempt with hints, confident",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: null,
      lastReviewedAt: null,
    },
    attempt: {
      outcome: "solved_with_hints",
      timeMinutes: 12,
      confidence: 4,
      difficulty: "easy",
      attemptedAt: "2026-12-16T10:00:00+05:30",
    },
    expected: {
      quality: 3,
      ease: 2.36,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: "2026-12-17T00:00:00+05:30",
      lastReviewedAt: "2026-12-16T10:00:00+05:30",
    },
  },
  {
    name: "F: first attempt with hints, low confidence resets",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: null,
      lastReviewedAt: null,
    },
    attempt: {
      outcome: "solved_with_hints",
      timeMinutes: 12,
      confidence: 3,
      difficulty: "easy",
      attemptedAt: "2026-12-16T10:00:00+05:30",
    },
    expected: {
      quality: 2,
      ease: 2.5,
      intervalDays: 1,
      repetitions: 0,
      nextReviewAt: "2026-12-17T00:00:00+05:30",
      lastReviewedAt: "2026-12-16T10:00:00+05:30",
    },
  },
  {
    name: "solved alone but slow loses one quality point",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: null,
      lastReviewedAt: null,
    },
    attempt: {
      outcome: "solved_alone",
      timeMinutes: 45,
      confidence: 5,
      difficulty: "medium",
      attemptedAt: "2026-12-16T10:00:00+05:30",
    },
    expected: {
      quality: 4,
      ease: 2.5,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: "2026-12-17T00:00:00+05:30",
      lastReviewedAt: "2026-12-16T10:00:00+05:30",
    },
  },
  {
    name: "solved alone, low confidence and slow",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: null,
      lastReviewedAt: null,
    },
    attempt: {
      outcome: "solved_alone",
      timeMinutes: 20,
      confidence: 3,
      difficulty: "easy",
      attemptedAt: "2026-12-16T10:00:00+05:30",
    },
    expected: {
      quality: 3,
      ease: 2.36,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: "2026-12-17T00:00:00+05:30",
      lastReviewedAt: "2026-12-16T10:00:00+05:30",
    },
  },
  {
    name: "ease floor at 1.3 (ninth consecutive quality-3 pass)",
    timezone: "Asia/Kolkata",
    state: {
      ease: 1.38,
      intervalDays: 6,
      repetitions: 2,
      nextReviewAt: "2026-12-23T00:00:00+05:30",
      lastReviewedAt: "2026-12-17T09:00:00+05:30",
    },
    attempt: {
      outcome: "solved_with_hints",
      timeMinutes: 10,
      confidence: 4,
      difficulty: "easy",
      attemptedAt: "2026-12-23T09:00:00+05:30",
    },
    expected: {
      quality: 3,
      ease: 1.3,
      intervalDays: 8,
      repetitions: 3,
      nextReviewAt: "2026-12-31T00:00:00+05:30",
      lastReviewedAt: "2026-12-23T09:00:00+05:30",
    },
  },
  {
    name: "rounding half up: 10 x 2.45 = 24.5 becomes 25",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.45,
      intervalDays: 10,
      repetitions: 3,
      nextReviewAt: "2026-12-26T00:00:00+05:30",
      lastReviewedAt: "2026-12-16T09:00:00+05:30",
    },
    attempt: {
      outcome: "solved_alone",
      timeMinutes: 10,
      confidence: 5,
      difficulty: "easy",
      attemptedAt: "2026-12-26T09:00:00+05:30",
    },
    expected: {
      quality: 5,
      ease: 2.55,
      intervalDays: 25,
      repetitions: 4,
      nextReviewAt: "2027-01-20T00:00:00+05:30",
      lastReviewedAt: "2026-12-26T09:00:00+05:30",
    },
  },
  {
    name: "timezone: 18:00Z is 23:30 IST, still the 16th locally",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: null,
      lastReviewedAt: null,
    },
    attempt: {
      outcome: "solved_alone",
      timeMinutes: 10,
      confidence: 5,
      difficulty: "easy",
      attemptedAt: "2026-12-16T18:00:00Z",
    },
    expected: {
      quality: 5,
      ease: 2.6,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: "2026-12-16T18:30:00Z",
      lastReviewedAt: "2026-12-16T18:00:00Z",
    },
  },
  {
    name: "timezone: 19:00Z is 00:30 IST, already the 17th locally",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: null,
      lastReviewedAt: null,
    },
    attempt: {
      outcome: "solved_alone",
      timeMinutes: 10,
      confidence: 5,
      difficulty: "easy",
      attemptedAt: "2026-12-16T19:00:00Z",
    },
    expected: {
      quality: 5,
      ease: 2.6,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: "2026-12-17T18:30:00Z",
      lastReviewedAt: "2026-12-16T19:00:00Z",
    },
  },
  {
    name: "review done 10 days late gets no adjustment",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.6,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: "2026-12-17T00:00:00+05:30",
      lastReviewedAt: "2026-12-16T10:00:00+05:30",
    },
    attempt: {
      outcome: "solved_alone",
      timeMinutes: 10,
      confidence: 5,
      difficulty: "easy",
      attemptedAt: "2026-12-27T09:00:00+05:30",
    },
    expected: {
      quality: 5,
      ease: 2.7,
      intervalDays: 6,
      repetitions: 2,
      nextReviewAt: "2027-01-02T00:00:00+05:30",
      lastReviewedAt: "2026-12-27T09:00:00+05:30",
    },
  },
  {
    name: "extra practice with quality 3+ leaves the schedule unchanged",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.7,
      intervalDays: 6,
      repetitions: 2,
      nextReviewAt: "2026-12-23T00:00:00+05:30",
      lastReviewedAt: "2026-12-17T09:00:00+05:30",
    },
    attempt: {
      outcome: "solved_alone",
      timeMinutes: 10,
      confidence: 5,
      difficulty: "easy",
      attemptedAt: "2026-12-19T09:00:00+05:30",
    },
    expected: {
      quality: 5,
      ease: 2.7,
      intervalDays: 6,
      repetitions: 2,
      nextReviewAt: "2026-12-23T00:00:00+05:30",
      lastReviewedAt: "2026-12-17T09:00:00+05:30",
    },
  },
  {
    name: "extra practice with quality below 3 resets",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.7,
      intervalDays: 6,
      repetitions: 2,
      nextReviewAt: "2026-12-23T00:00:00+05:30",
      lastReviewedAt: "2026-12-17T09:00:00+05:30",
    },
    attempt: {
      outcome: "failed",
      timeMinutes: 10,
      confidence: 2,
      difficulty: "easy",
      attemptedAt: "2026-12-19T09:00:00+05:30",
    },
    expected: {
      quality: 0,
      ease: 2.7,
      intervalDays: 1,
      repetitions: 0,
      nextReviewAt: "2026-12-20T00:00:00+05:30",
      lastReviewedAt: "2026-12-19T09:00:00+05:30",
    },
  },
  {
    name: "hard problem at exactly 60 minutes is not slow",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: null,
      lastReviewedAt: null,
    },
    attempt: {
      outcome: "solved_alone",
      timeMinutes: 60,
      confidence: 5,
      difficulty: "hard",
      attemptedAt: "2026-12-16T10:00:00+05:30",
    },
    expected: {
      quality: 5,
      ease: 2.6,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: "2026-12-17T00:00:00+05:30",
      lastReviewedAt: "2026-12-16T10:00:00+05:30",
    },
  },
  {
    name: "hard problem at 61 minutes is slow",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: null,
      lastReviewedAt: null,
    },
    attempt: {
      outcome: "solved_alone",
      timeMinutes: 61,
      confidence: 5,
      difficulty: "hard",
      attemptedAt: "2026-12-16T10:00:00+05:30",
    },
    expected: {
      quality: 4,
      ease: 2.5,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: "2026-12-17T00:00:00+05:30",
      lastReviewedAt: "2026-12-16T10:00:00+05:30",
    },
  },
  {
    name: "quality clamps at 0",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: null,
      lastReviewedAt: null,
    },
    attempt: {
      outcome: "failed",
      timeMinutes: 20,
      confidence: 1,
      difficulty: "easy",
      attemptedAt: "2026-12-16T10:00:00+05:30",
    },
    expected: {
      quality: 0,
      ease: 2.5,
      intervalDays: 1,
      repetitions: 0,
      nextReviewAt: "2026-12-17T00:00:00+05:30",
      lastReviewedAt: "2026-12-16T10:00:00+05:30",
    },
  },
  {
    name: "one minute before the due date is extra practice",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.7,
      intervalDays: 6,
      repetitions: 2,
      nextReviewAt: "2026-12-23T00:00:00+05:30",
      lastReviewedAt: "2026-12-17T09:00:00+05:30",
    },
    attempt: {
      outcome: "solved_alone",
      timeMinutes: 10,
      confidence: 5,
      difficulty: "easy",
      attemptedAt: "2026-12-22T23:59:00+05:30",
    },
    expected: {
      quality: 5,
      ease: 2.7,
      intervalDays: 6,
      repetitions: 2,
      nextReviewAt: "2026-12-23T00:00:00+05:30",
      lastReviewedAt: "2026-12-17T09:00:00+05:30",
    },
  },
  {
    name: "due date at local midnight counts as a scheduled review",
    timezone: "Asia/Kolkata",
    state: {
      ease: 2.7,
      intervalDays: 6,
      repetitions: 2,
      nextReviewAt: "2026-12-23T00:00:00+05:30",
      lastReviewedAt: "2026-12-17T09:00:00+05:30",
    },
    attempt: {
      outcome: "solved_alone",
      timeMinutes: 10,
      confidence: 5,
      difficulty: "easy",
      attemptedAt: "2026-12-23T00:00:00+05:30",
    },
    expected: {
      quality: 5,
      ease: 2.8,
      intervalDays: 16,
      repetitions: 3,
      nextReviewAt: "2027-01-08T00:00:00+05:30",
      lastReviewedAt: "2026-12-23T00:00:00+05:30",
    },
  },
  {
    name: "DST: calendar days, not 24-hour blocks (New York, March 2027)",
    timezone: "America/New_York",
    state: {
      ease: 2.6,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: "2027-03-10T00:00:00-05:00",
      lastReviewedAt: "2027-03-09T09:00:00-05:00",
    },
    attempt: {
      outcome: "solved_alone",
      timeMinutes: 10,
      confidence: 5,
      difficulty: "easy",
      attemptedAt: "2027-03-10T09:00:00-05:00",
    },
    expected: {
      quality: 5,
      ease: 2.7,
      intervalDays: 6,
      repetitions: 2,
      nextReviewAt: "2027-03-16T00:00:00-04:00",
      lastReviewedAt: "2027-03-10T09:00:00-05:00",
    },
  },
];

const toDate = (s: string | null) => (s === null ? null : new Date(s));
const iso = (d: Date | null) => (d === null ? null : d.toISOString());

describe("nextSchedule", () => {
  it.each(rows)("$name", ({ state, attempt, timezone, expected }) => {
    const result = nextSchedule(
      {
        ease: state.ease,
        intervalDays: state.intervalDays,
        repetitions: state.repetitions,
        nextReviewAt: toDate(state.nextReviewAt),
        lastReviewedAt: toDate(state.lastReviewedAt),
      },
      { ...attempt, attemptedAt: new Date(attempt.attemptedAt) },
      timezone,
    );

    expect(result.quality).toBe(expected.quality);
    expect(result.ease).toBe(expected.ease);
    expect(result.intervalDays).toBe(expected.intervalDays);
    expect(result.repetitions).toBe(expected.repetitions);
    expect(iso(result.nextReviewAt)).toBe(
      new Date(expected.nextReviewAt).toISOString(),
    );
    expect(iso(result.lastReviewedAt)).toBe(
      new Date(expected.lastReviewedAt).toISOString(),
    );
  });
});
