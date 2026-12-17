import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { Problem } from "../models/Problem";
import { startTestDatabase, stopTestDatabase, testConfig } from "./helpers";

// Gaps left by stats.test.ts: response shape, query validation, the 200 item cap,
// the /stats/topics sort order, never-attempted topics and the generic 500 for a real route.
// Rule reference: docs/SPEC.md, "Queue and stats".
//
// Frozen clock: 2026-12-16T06:00:00Z. Every user here has timezone UTC, so "today" is 2026-12-16.
// Problems are inserted directly so these tests do not depend on the scheduler.
// Every test registers its own user, so no collection clearing is needed.

const NOW = "2026-12-16T06:00:00Z";
const app = createApp(testConfig);

type Agent = ReturnType<typeof request.agent>;
type Outcome = "solved_alone" | "solved_with_hints" | "failed";
type Seed = {
  title: string;
  topics?: string[];
  attempts?: { outcome: Outcome; at: string }[];
  nextReviewAt?: string | null;
};

let emailCounter = 0;

beforeAll(async () => {
  await startTestDatabase();
  // Fake timers start after the database is up and fake only Date, so the driver's own timers keep working.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

afterAll(async () => {
  vi.useRealTimers();
  await stopTestDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function signUp(): Promise<{ agent: Agent; userId: string }> {
  emailCounter += 1;
  const agent = request.agent(app);
  const res = await agent
    .post("/api/auth/register")
    .send({ email: `stats-routes-${emailCounter}@example.com`, password: "Passw0rd!stats", timezone: "UTC" });
  expect(res.status).toBe(201);
  return { agent, userId: res.body.id as string };
}

/** Inserts problems for a user and returns their ids in the order given. */
async function insertProblems(userId: string, seeds: Seed[]): Promise<string[]> {
  const docs = seeds.map((seed) => {
    const attempts = (seed.attempts ?? []).map((attempt) => ({
      attemptedAt: new Date(attempt.at),
      outcome: attempt.outcome,
      timeMinutes: 10,
      confidence: 3,
      quality: 3,
    }));
    return {
      userId: new mongoose.Types.ObjectId(userId),
      title: seed.title,
      platform: "other",
      difficulty: "easy",
      topics: seed.topics ?? [],
      attempts,
      ease: 2.5,
      intervalDays: attempts.length ? 1 : 0,
      repetitions: attempts.length ? 1 : 0,
      nextReviewAt: seed.nextReviewAt ? new Date(seed.nextReviewAt) : null,
      lastReviewedAt: attempts.length ? attempts[attempts.length - 1].attemptedAt : null,
      version: attempts.length,
      createdAt: new Date(NOW),
      updatedAt: new Date(NOW),
    };
  });
  const result = await mongoose.connection.collection(Problem.collection.name).insertMany(docs as any[]);
  return docs.map((_doc, index) => String(result.insertedIds[index]));
}

const ATTEMPTED_AT = "2026-12-15T10:00:00Z";
const failedOnce = [{ outcome: "failed" as const, at: ATTEMPTED_AT }];
const solvedOnce = [{ outcome: "solved_alone" as const, at: ATTEMPTED_AT }];

describe("queue, summary and topics: response shape", () => {
  async function userWithData() {
    const user = await signUp();
    await insertProblems(user.userId, [
      { title: "Two Sum", topics: ["arrays"], attempts: failedOnce, nextReviewAt: "2026-12-15T00:00:00Z" },
    ]);
    return user;
  }

  function expectNoInternals(text: string) {
    expect(text).not.toContain("_id");
    expect(text).not.toContain("__v");
    expect(text).not.toContain("passwordHash");
  }

  it("GET /api/queue/today never exposes _id, __v or passwordHash", async () => {
    const { agent } = await userWithData();

    const res = await agent.get("/api/queue/today");

    expect(res.body.items).toHaveLength(1);
    expectNoInternals(res.text);
  });

  it("GET /api/stats/summary never exposes _id, __v or passwordHash", async () => {
    const { agent } = await userWithData();

    const res = await agent.get("/api/stats/summary");

    expect(res.body.totalProblems).toBe(1);
    expectNoInternals(res.text);
  });

  it("GET /api/stats/topics never exposes _id, __v or passwordHash", async () => {
    const { agent } = await userWithData();

    const res = await agent.get("/api/stats/topics");

    expect(res.body.items).toHaveLength(1);
    expectNoInternals(res.text);
  });
});

describe("queue, summary and topics: query validation", () => {
  const paths = ["/api/queue/today", "/api/stats/summary", "/api/stats/topics"];

  it.each(paths)("GET %s rejects an unknown query parameter with 400 VALIDATION_ERROR", async (path) => {
    const { agent } = await signUp();

    const res = await agent.get(`${path}?page=2`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details).toEqual([{ path: "page", message: "Unrecognized field" }]);
  });

  it.each(paths)("GET %s still answers a request with no query", async (path) => {
    const { agent } = await signUp();

    const res = await agent.get(path);

    expect(res.status).toBe(200);
  });
});

describe("queue cap of 200 items", () => {
  const TOTAL = 205;
  const CAP = 200;
  let agent: Agent;
  let ids: string[];

  beforeAll(async () => {
    const user = await signUp();
    agent = user.agent;
    // Indexes 0 to 99: 2026-12-15T00:00Z plus i minutes (before today, so overdue).
    // Indexes 100 to 204: 2026-12-16T00:00Z plus (i - 100) minutes (today, so due today).
    // Every nextReviewAt is distinct and rises with i, so the queue order is the insertion order.
    const seeds: Seed[] = Array.from({ length: TOTAL }, (_, i) => {
      const base =
        i < 100
          ? Date.parse("2026-12-15T00:00:00Z") + i * 60_000
          : Date.parse("2026-12-16T00:00:00Z") + (i - 100) * 60_000;
      return {
        title: `Problem ${i}`,
        topics: ["arrays"],
        attempts: failedOnce,
        nextReviewAt: new Date(base).toISOString(),
      };
    });
    ids = await insertProblems(user.userId, seeds);
  });

  it("returns exactly 200 items and they are the 200 earliest due, earliest first", async () => {
    const res = await agent.get("/api/queue/today");

    expect(res.body.items).toHaveLength(CAP);
    expect(res.body.items.map((item: { id: string }) => item.id)).toEqual(ids.slice(0, CAP));
  });

  it("does not cap the summary counts: overdue (100) plus due today (105) covers all 205 problems", async () => {
    const res = await agent.get("/api/stats/summary");

    expect(res.body.overdue).toBe(100);
    expect(res.body.dueToday).toBe(105);
    expect(res.body.totalProblems).toBe(TOTAL);
  });
});

describe("GET /api/stats/topics: sort order and never-attempted topics", () => {
  it("sorts by mastery ascending with nulls last, then attemptedProblems descending, then topic name ascending", async () => {
    const { agent, userId } = await signUp();
    // Hand computed (mastery = share of attempted problems whose latest attempt was solved_alone):
    //   zeta:    1 problem, failed                   -> attemptedProblems 1, mastery 0
    //   beta:    2 problems, both failed             -> attemptedProblems 2, mastery 0
    //   alpha:   1 problem, failed                   -> attemptedProblems 1, mastery 0
    //   mid:     2 problems, one solved, one failed  -> attemptedProblems 2, mastery 50
    //   strong:  1 problem, solved                   -> attemptedProblems 1, mastery 100
    //   b-never and a-never: no attempts             -> attemptedProblems 0, mastery null
    // Order: mastery 0 first (beta before alpha and zeta because 2 attempted problems beats 1, then alpha before
    // zeta by name), then mid (50), then strong (100), then the null mastery topics by name.
    await insertProblems(userId, [
      { title: "z1", topics: ["zeta"], attempts: failedOnce },
      { title: "b1", topics: ["beta"], attempts: failedOnce },
      { title: "b2", topics: ["beta"], attempts: failedOnce },
      { title: "a1", topics: ["alpha"], attempts: failedOnce },
      { title: "m1", topics: ["mid"], attempts: solvedOnce },
      { title: "m2", topics: ["mid"], attempts: failedOnce },
      { title: "s1", topics: ["strong"], attempts: solvedOnce },
      { title: "bn", topics: ["b-never"] },
      { title: "an", topics: ["a-never"] },
    ]);

    const res = await agent.get("/api/stats/topics");

    expect(res.body.items.map((topic: { topic: string }) => topic.topic)).toEqual([
      "beta",
      "alpha",
      "zeta",
      "mid",
      "strong",
      "a-never",
      "b-never",
    ]);
  });

  it("reports null rate, average and mastery and enoughData false for a topic that was never attempted", async () => {
    const { agent, userId } = await signUp();
    await insertProblems(userId, [
      { title: "f1", topics: ["fresh"] },
      { title: "f2", topics: ["fresh"] },
      { title: "f3", topics: ["fresh"] },
    ]);

    const res = await agent.get("/api/stats/topics");

    expect(res.body.items).toEqual([
      {
        topic: "fresh",
        problems: 3,
        attemptedProblems: 0,
        attempts: 0,
        solvedAloneRate: null,
        avgTimeMinutes: null,
        masteryPercent: null,
        enoughData: false,
      },
    ]);
  });
});

describe("a failing real route", () => {
  it("GET /api/queue/today returns the generic 500 envelope without leaking the real error", async () => {
    const { agent } = await signUp();
    vi.spyOn(Problem, "find").mockImplementation(() => {
      throw new Error("mongo password is hunter2 at /srv/app/db.ts:42");
    });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await agent.get("/api/queue/today");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: "INTERNAL_ERROR", message: "Something went wrong" } });
    expect(res.text).not.toContain("hunter2");
    expect(res.text).not.toContain("db.ts");
    expect(logged).toHaveBeenCalled();
  });
});
