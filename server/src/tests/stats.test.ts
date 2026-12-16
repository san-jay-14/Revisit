import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { createApp } from "../app";
import { Problem } from "../models/Problem";
import { startTestDatabase, stopTestDatabase, testConfig } from "./helpers";

// Queue and stats tests. FIXTURE and EXPECTED were written BEFORE the implementation.
// Rule reference: docs/SPEC.md, "Queue and stats".
//
// NOTE: the fixture and expected values were drafted in a Claude chat and cross-checked with an
// independent reference calculation (0 mismatches). Recompute some of them by hand before relying on them.
//
// Frozen clock: 2026-12-16T06:00:00Z = 11:30 IST on the 16th (Asia/Kolkata) and 01:00 EST on the 16th (America/New_York).
// Problems are inserted directly into MongoDB so these tests do not depend on the scheduler.
// Users: A = main dataset, B = another user (isolation), C = New York (23:50 and 00:10 local boundary), D = no data.
//
// Assumptions to confirm against docs/SPEC.md (change HARNESS code, never FIXTURE or EXPECTED):
//  1. dueToday = queue items whose nextReviewAt falls on today's local date. overdue = queue items due on an earlier local date.
//  2. A topic's `problems` counts every problem carrying that topic, including never-attempted ones.
//  3. attemptsLast7Days is ordered oldest to newest, 7 entries ending today, dates formatted YYYY-MM-DD in the user's timezone.
//  4. solvedAloneRate is a 0..1 fraction over attempts (null when there are none). masteryPercent is an integer 0..100.
//  5. Topics are looked up by name, so the sort order is not tested here.

type Att = {
  outcome: string;
  timeMinutes: number;
  confidence: number;
  attemptedAt: string;
};
type Prob = {
  key: string;
  title: string;
  difficulty: string;
  topics: string[];
  ease: number;
  nextReviewAt: string | null;
  attempts: Att[];
};
type UserFx = { timezone: string; problems: Prob[] };

const FIXTURE: { now: string; users: Record<string, UserFx> } = {
  now: "2026-12-16T06:00:00Z",
  users: {
    A: {
      timezone: "Asia/Kolkata",
      problems: [
        {
          key: "P1",
          title: "Two Sum",
          difficulty: "easy",
          topics: ["arrays", "hash map"],
          ease: 2.5,
          nextReviewAt: "2026-12-14T00:00:00+05:30",
          attempts: [
            {
              outcome: "failed",
              timeMinutes: 20,
              confidence: 2,
              attemptedAt: "2026-12-12T10:00:00+05:30",
            },
            {
              outcome: "solved_with_hints",
              timeMinutes: 15,
              confidence: 3,
              attemptedAt: "2026-12-13T10:00:00+05:30",
            },
            {
              outcome: "solved_alone",
              timeMinutes: 8,
              confidence: 5,
              attemptedAt: "2026-12-15T23:50:00+05:30",
            },
          ],
        },
        {
          key: "P2",
          title: "Valid Parentheses",
          difficulty: "easy",
          topics: ["stacks", "strings"],
          ease: 2.7,
          nextReviewAt: "2026-12-17T00:00:00+05:30",
          attempts: [
            {
              outcome: "solved_alone",
              timeMinutes: 5,
              confidence: 5,
              attemptedAt: "2026-12-16T00:10:00+05:30",
            },
          ],
        },
        {
          key: "P3",
          title: "LRU Cache",
          difficulty: "medium",
          topics: ["design", "hash map"],
          ease: 2.5,
          nextReviewAt: "2026-12-16T00:00:00+05:30",
          attempts: [
            {
              outcome: "failed",
              timeMinutes: 40,
              confidence: 1,
              attemptedAt: "2026-12-10T10:00:00+05:30",
            },
            {
              outcome: "solved_with_hints",
              timeMinutes: 35,
              confidence: 3,
              attemptedAt: "2026-12-11T10:00:00+05:30",
            },
          ],
        },
        {
          key: "P4",
          title: "Median of Two Sorted Arrays",
          difficulty: "hard",
          topics: ["arrays", "binary search"],
          ease: 2.1,
          nextReviewAt: "2026-12-16T23:59:59+05:30",
          attempts: [
            {
              outcome: "failed",
              timeMinutes: 90,
              confidence: 1,
              attemptedAt: "2026-12-15T02:00:00+05:30",
            },
          ],
        },
        {
          key: "P5",
          title: "Never attempted",
          difficulty: "easy",
          topics: ["arrays"],
          ease: 2.5,
          nextReviewAt: null,
          attempts: [],
        },
        {
          key: "P7",
          title: "Climbing Stairs",
          difficulty: "easy",
          topics: ["dp", "arrays"],
          ease: 1.9,
          nextReviewAt: "2026-12-16T00:00:00+05:30",
          attempts: [
            {
              outcome: "solved_with_hints",
              timeMinutes: 12,
              confidence: 3,
              attemptedAt: "2026-12-13T14:00:00+05:30",
            },
          ],
        },
      ],
    },
    B: {
      timezone: "Asia/Kolkata",
      problems: [
        {
          key: "B1",
          title: "Other user problem",
          difficulty: "easy",
          topics: ["arrays"],
          ease: 2.5,
          nextReviewAt: "2026-12-10T00:00:00+05:30",
          attempts: [
            {
              outcome: "solved_alone",
              timeMinutes: 5,
              confidence: 5,
              attemptedAt: "2026-12-16T09:00:00+05:30",
            },
          ],
        },
      ],
    },
    C: {
      timezone: "America/New_York",
      problems: [
        {
          key: "C1",
          title: "NY boundary",
          difficulty: "easy",
          topics: ["arrays"],
          ease: 2.5,
          nextReviewAt: "2026-12-20T00:00:00-05:00",
          attempts: [
            {
              outcome: "solved_alone",
              timeMinutes: 5,
              confidence: 5,
              attemptedAt: "2026-12-16T04:50:00Z",
            },
            {
              outcome: "solved_alone",
              timeMinutes: 5,
              confidence: 5,
              attemptedAt: "2026-12-16T05:10:00Z",
            },
          ],
        },
      ],
    },
    D: {
      timezone: "Asia/Kolkata",
      problems: [],
    },
  },
};

const EXPECTED: Record<
  string,
  {
    queue: [string, number][];
    summary: Record<string, unknown>;
    topics: Record<
      string,
      {
        problems: number;
        attempts: number;
        solvedAloneRate: number;
        avgTimeMinutes: number;
        masteryPercent: number;
        enoughData: boolean;
      }
    >;
  }
> = {
  A: {
    queue: [
      ["P1", 2],
      ["P7", 0],
      ["P3", 0],
      ["P4", 0],
    ],
    summary: {
      totalProblems: 6,
      totalAttempts: 8,
      dueToday: 3,
      overdue: 1,
      currentStreak: 2,
      longestStreak: 4,
      attemptsLast7Days: [
        { date: "2026-12-10", count: 1 },
        { date: "2026-12-11", count: 1 },
        { date: "2026-12-12", count: 1 },
        { date: "2026-12-13", count: 2 },
        { date: "2026-12-14", count: 0 },
        { date: "2026-12-15", count: 2 },
        { date: "2026-12-16", count: 1 },
      ],
      solvedAloneRate: 0.25,
    },
    topics: {
      arrays: {
        problems: 4,
        attempts: 5,
        solvedAloneRate: 0.2,
        avgTimeMinutes: 29.0,
        masteryPercent: 33,
        enoughData: true,
      },
      "hash map": {
        problems: 2,
        attempts: 5,
        solvedAloneRate: 0.2,
        avgTimeMinutes: 23.6,
        masteryPercent: 50,
        enoughData: false,
      },
      stacks: {
        problems: 1,
        attempts: 1,
        solvedAloneRate: 1.0,
        avgTimeMinutes: 5.0,
        masteryPercent: 100,
        enoughData: false,
      },
      strings: {
        problems: 1,
        attempts: 1,
        solvedAloneRate: 1.0,
        avgTimeMinutes: 5.0,
        masteryPercent: 100,
        enoughData: false,
      },
      design: {
        problems: 1,
        attempts: 2,
        solvedAloneRate: 0.0,
        avgTimeMinutes: 37.5,
        masteryPercent: 0,
        enoughData: false,
      },
      "binary search": {
        problems: 1,
        attempts: 1,
        solvedAloneRate: 0.0,
        avgTimeMinutes: 90.0,
        masteryPercent: 0,
        enoughData: false,
      },
      dp: {
        problems: 1,
        attempts: 1,
        solvedAloneRate: 0.0,
        avgTimeMinutes: 12.0,
        masteryPercent: 0,
        enoughData: false,
      },
    },
  },
  B: {
    queue: [["B1", 6]],
    summary: {
      totalProblems: 1,
      totalAttempts: 1,
      dueToday: 0,
      overdue: 1,
      currentStreak: 1,
      longestStreak: 1,
      solvedAloneRate: 1.0,
    },
    topics: {
      arrays: {
        problems: 1,
        attempts: 1,
        solvedAloneRate: 1.0,
        avgTimeMinutes: 5.0,
        masteryPercent: 100,
        enoughData: false,
      },
    },
  },
  C: {
    queue: [],
    summary: {
      totalProblems: 1,
      totalAttempts: 2,
      dueToday: 0,
      overdue: 0,
      currentStreak: 2,
      longestStreak: 2,
      attemptsLast7Days: [
        { date: "2026-12-10", count: 0 },
        { date: "2026-12-11", count: 0 },
        { date: "2026-12-12", count: 0 },
        { date: "2026-12-13", count: 0 },
        { date: "2026-12-14", count: 0 },
        { date: "2026-12-15", count: 1 },
        { date: "2026-12-16", count: 1 },
      ],
      solvedAloneRate: 1.0,
    },
    topics: {
      arrays: {
        problems: 1,
        attempts: 2,
        solvedAloneRate: 1.0,
        avgTimeMinutes: 5.0,
        masteryPercent: 100,
        enoughData: false,
      },
    },
  },
  D: {
    queue: [],
    summary: {
      totalProblems: 0,
      totalAttempts: 0,
      dueToday: 0,
      overdue: 0,
      currentStreak: 0,
      longestStreak: 0,
      solvedAloneRate: null,
    },
    topics: {},
  },
};

// ---------- HARNESS (adapt this part if needed) ----------
const app = createApp(testConfig);
const agents: Record<string, ReturnType<typeof request.agent>> = {};
const idByKey: Record<string, string> = {};

const listOf = (b: any) => (Array.isArray(b) ? b : b.items);
const idOf = (x: any) => String(x.id ?? x._id);
const topicName = (t: any) => t.topic ?? t.name;

beforeAll(async () => {
  // Same database setup as the other test files. Fake timers start after the database is up,
  // and fake only Date, so the database driver's own timers keep working.
  await startTestDatabase();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(FIXTURE.now));

  // Raw collection of the Problem model: the fixture is inserted directly, bypassing the scheduler.
  const col = mongoose.connection.collection(Problem.collection.name);
  for (const [name, u] of Object.entries(FIXTURE.users)) {
    const agent = request.agent(app);
    const email = `stats-${name.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
    const reg = await agent
      .post("/api/auth/register")
      .send({ email, password: "Passw0rd!stats", timezone: u.timezone });
    expect(reg.status).toBe(201);
    agents[name] = agent;
    const userId = new mongoose.Types.ObjectId(String(reg.body.id));
    const docs = u.problems.map((p) => {
      const attempts = p.attempts.map((a) => ({
        ...a,
        attemptedAt: new Date(a.attemptedAt),
        quality: 3,
      }));
      const last = attempts.length
        ? attempts[attempts.length - 1].attemptedAt
        : null;
      return {
        userId,
        title: p.title,
        platform: "other",
        difficulty: p.difficulty,
        topics: p.topics,
        attempts,
        ease: p.ease,
        intervalDays: attempts.length ? 1 : 0,
        repetitions: attempts.length ? 1 : 0,
        nextReviewAt: p.nextReviewAt ? new Date(p.nextReviewAt) : null,
        lastReviewedAt: last,
        version: attempts.length,
        createdAt: new Date(FIXTURE.now),
        updatedAt: new Date(FIXTURE.now),
        __key: p.key,
      };
    });
    if (docs.length) {
      const res = await col.insertMany(
        docs.map(({ __key, ...doc }) => doc) as any[],
      );
      docs.forEach((d, i) => {
        idByKey[d.__key] = String(res.insertedIds[i]);
      });
    }
  }
});

afterAll(async () => {
  vi.useRealTimers();
  await stopTestDatabase();
});
// ---------- END HARNESS ----------

describe("GET /api/queue/today", () => {
  it.each(["A", "B", "C", "D"])(
    "user %s: items, order and daysOverdue",
    async (u) => {
      const res = await agents[u].get("/api/queue/today");
      expect(res.status).toBe(200);
      const got = listOf(res.body).map((i: any) => [idOf(i), i.daysOverdue]);
      const want = EXPECTED[u].queue.map(([key, days]) => [idByKey[key], days]);
      expect(got).toEqual(want);
    },
  );

  it("excludes a problem due exactly at the start of tomorrow (P2) and never-attempted problems (P5)", async () => {
    const ids = listOf((await agents.A.get("/api/queue/today")).body).map(idOf);
    expect(ids).not.toContain(idByKey.P2);
    expect(ids).not.toContain(idByKey.P5);
  });

  it("breaks a nextReviewAt tie by lower ease first (P7 ease 1.9 before P3 ease 2.5)", async () => {
    const ids = listOf((await agents.A.get("/api/queue/today")).body).map(idOf);
    expect(ids.indexOf(idByKey.P7)).toBeLessThan(ids.indexOf(idByKey.P3));
  });

  it("requires authentication", async () => {
    expect((await request(app).get("/api/queue/today")).status).toBe(401);
  });
});

describe("GET /api/stats/summary", () => {
  it.each(["A", "B", "C", "D"])("user %s: summary numbers", async (u) => {
    const res = await agents[u].get("/api/stats/summary");
    expect(res.status).toBe(200);
    const want = EXPECTED[u].summary as Record<string, any>;
    for (const [field, value] of Object.entries(want)) {
      if (field === "solvedAloneRate" && typeof value === "number")
        expect(res.body[field]).toBeCloseTo(value, 6);
      else expect(res.body[field]).toEqual(value);
    }
  });

  it("user D (no data): attemptsLast7Days has 7 zero entries ending today", async () => {
    const days = (await agents.D.get("/api/stats/summary")).body
      .attemptsLast7Days;
    expect(days).toHaveLength(7);
    expect(days.every((d: any) => d.count === 0)).toBe(true);
    expect(days[6].date).toBe("2026-12-16");
  });

  it("requires authentication", async () => {
    expect((await request(app).get("/api/stats/summary")).status).toBe(401);
  });
});

describe("GET /api/stats/topics", () => {
  it.each(["A", "B", "C", "D"])("user %s: per-topic numbers", async (u) => {
    const res = await agents[u].get("/api/stats/topics");
    expect(res.status).toBe(200);
    const rows = listOf(res.body);
    const byName = Object.fromEntries(rows.map((t: any) => [topicName(t), t]));
    expect(Object.keys(byName).sort()).toEqual(
      Object.keys(EXPECTED[u].topics).sort(),
    );
    for (const [name, want] of Object.entries(EXPECTED[u].topics)) {
      const got = byName[name];
      expect(got.problems, `${name}.problems`).toBe(want.problems);
      expect(got.attempts, `${name}.attempts`).toBe(want.attempts);
      expect(got.solvedAloneRate, `${name}.solvedAloneRate`).toBeCloseTo(
        want.solvedAloneRate,
        6,
      );
      expect(got.avgTimeMinutes, `${name}.avgTimeMinutes`).toBeCloseTo(
        want.avgTimeMinutes,
        6,
      );
      expect(got.masteryPercent, `${name}.masteryPercent`).toBe(
        want.masteryPercent,
      );
      expect(got.enoughData, `${name}.enoughData`).toBe(want.enoughData);
    }
  });

  it("requires authentication", async () => {
    expect((await request(app).get("/api/stats/topics")).status).toBe(401);
  });
});
