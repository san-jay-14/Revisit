import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { Problem } from "../models/Problem";
import { startTestDatabase, stopTestDatabase, testConfig } from "./helpers";

// DST: a local day is not always 24 hours. America/New_York in 2026:
//   spring forward on Sunday 2026-03-08 (that local day has 23 hours; EST is UTC-5, EDT is UTC-4)
//   fall back on Sunday 2026-11-01 (that local day has 25 hours)
// Every scenario freezes the clock, registers its user at that time, and inserts problems directly.
// Rule reference: docs/SPEC.md, "Queue and stats" and "Use the user's timezone".

const app = createApp(testConfig);

type Agent = ReturnType<typeof request.agent>;
type Seed = { title: string; nextReviewAt: string | null; attemptsAt: string[] };

let emailCounter = 0;

beforeAll(async () => {
  await startTestDatabase();
  // Fake timers start after the database is up and fake only Date, so the driver's own timers keep working.
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterAll(async () => {
  vi.useRealTimers();
  await stopTestDatabase();
});

/** Freezes the clock, then registers a New York user and inserts their problems. Returns ids in seed order. */
async function scenario(now: string, seeds: Seed[]): Promise<{ agent: Agent; ids: string[] }> {
  vi.setSystemTime(new Date(now));
  emailCounter += 1;
  const agent = request.agent(app);
  const res = await agent
    .post("/api/auth/register")
    .send({ email: `dst-${emailCounter}@example.com`, password: "Passw0rd!dst", timezone: "America/New_York" });
  expect(res.status).toBe(201);

  const docs = seeds.map((seed) => {
    const attempts = seed.attemptsAt.map((at) => ({
      attemptedAt: new Date(at),
      outcome: "failed",
      timeMinutes: 10,
      confidence: 3,
      quality: 1,
    }));
    return {
      userId: new mongoose.Types.ObjectId(res.body.id as string),
      title: seed.title,
      platform: "other",
      difficulty: "easy",
      topics: [],
      attempts,
      ease: 2.5,
      intervalDays: 1,
      repetitions: 0,
      nextReviewAt: seed.nextReviewAt ? new Date(seed.nextReviewAt) : null,
      lastReviewedAt: attempts.length ? attempts[attempts.length - 1].attemptedAt : null,
      version: attempts.length,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    };
  });
  const result = await mongoose.connection.collection(Problem.collection.name).insertMany(docs as any[]);
  return { agent, ids: docs.map((_doc, index) => String(result.insertedIds[index])) };
}

describe("spring forward: the local day of 2026-03-08 has 23 hours", () => {
  // Now is 2026-03-09T16:00:00Z, which is 12:00 EDT on the 9th. Today starts at 2026-03-09T04:00:00Z.
  const NOW = "2026-03-09T16:00:00Z";
  let agent: Agent;
  let ids: string[];

  beforeAll(async () => {
    // Due at 2026-03-07T05:00:00Z, which is local midnight (EST) of the 7th.
    ({ agent, ids } = await scenario(NOW, [
      { title: "Due on the 7th", nextReviewAt: "2026-03-07T05:00:00Z", attemptsAt: ["2026-03-01T15:00:00Z"] },
    ]));
  });

  it("counts daysOverdue in local calendar days: the 7th to the 9th is 2, although only 47 hours passed", async () => {
    // 47 hours from 2026-03-07T05:00Z to 2026-03-09T04:00Z: dividing by 24 and flooring would give 1.
    vi.setSystemTime(new Date(NOW));

    const res = await agent.get("/api/queue/today");

    expect(res.body.items.map((item: { id: string; daysOverdue: number }) => [item.id, item.daysOverdue])).toEqual([
      [ids[0], 2],
    ]);
  });
});

describe("fall back: the local day of 2026-11-01 has 25 hours", () => {
  // Now is 2026-11-01T12:00:00Z, which is 07:00 EST on the 1st. Today starts at 2026-11-01T04:00:00Z (EDT)
  // and tomorrow starts at 2026-11-02T05:00:00Z (EST).
  const NOW = "2026-11-01T12:00:00Z";
  let agent: Agent;
  let ids: string[];

  beforeAll(async () => {
    const attemptsAt = ["2026-10-20T15:00:00Z"];
    ({ agent, ids } = await scenario(NOW, [
      // 03:59:59Z on the 1st is 23:59:59 EDT on 2026-10-31: overdue by one local day.
      { title: "Last second of yesterday", nextReviewAt: "2026-11-01T03:59:59Z", attemptsAt },
      // 04:00:00Z is exactly local midnight of the 1st: due today.
      { title: "Start of today", nextReviewAt: "2026-11-01T04:00:00Z", attemptsAt },
      // 04:30:00Z on the 2nd is 23:30 EST on the 1st: still today, 24 hours after today started.
      { title: "Late tonight", nextReviewAt: "2026-11-02T04:30:00Z", attemptsAt },
      // 05:00:00Z on the 2nd is exactly local midnight of the 2nd: tomorrow, not in the queue.
      { title: "Start of tomorrow", nextReviewAt: "2026-11-02T05:00:00Z", attemptsAt },
    ]));
  });

  it("keeps a problem due at 23:30 local in today's queue, 25 hours after the day began", async () => {
    // Adding 24 hours to the start of today would put "tomorrow" at 04:00Z on the 2nd and wrongly drop this one.
    vi.setSystemTime(new Date(NOW));

    const res = await agent.get("/api/queue/today");

    expect(res.body.items.map((item: { id: string; daysOverdue: number }) => [item.id, item.daysOverdue])).toEqual([
      [ids[0], 1],
      [ids[1], 0],
      [ids[2], 0],
    ]);
  });

  it("leaves a problem due exactly at local midnight of the next day out of the queue", async () => {
    vi.setSystemTime(new Date(NOW));

    const res = await agent.get("/api/queue/today");

    expect(res.body.items.map((item: { id: string }) => item.id)).not.toContain(ids[3]);
  });

  it("uses the same day boundaries for the summary: 2 due today, 1 overdue, none counted for tomorrow", async () => {
    vi.setSystemTime(new Date(NOW));

    const res = await agent.get("/api/stats/summary");

    expect(res.body.dueToday).toBe(2);
    expect(res.body.overdue).toBe(1);
  });
});

describe("streak across the spring-forward night", () => {
  // Now is 2026-03-09T16:00:00Z, which is 12:00 EDT on the 9th.
  const NOW = "2026-03-09T16:00:00Z";
  let agent: Agent;

  beforeAll(async () => {
    // Three attempts on three local days:
    //   2026-03-07T15:00:00Z is 10:00 EST on the 7th
    //   2026-03-09T03:30:00Z is 23:30 EDT on the 8th (a UTC day count would call this the 9th)
    //   2026-03-09T13:00:00Z is 09:00 EDT on the 9th
    ({ agent } = await scenario(NOW, [
      {
        title: "Three days in a row",
        nextReviewAt: "2026-03-10T05:00:00Z",
        attemptsAt: ["2026-03-07T15:00:00Z", "2026-03-09T03:30:00Z", "2026-03-09T13:00:00Z"],
      },
    ]));
  });

  it("counts the 7th, 8th and 9th as a current streak of 3", async () => {
    vi.setSystemTime(new Date(NOW));

    const res = await agent.get("/api/stats/summary");

    expect(res.body.currentStreak).toBe(3);
  });

  it("counts the 7th, 8th and 9th as a longest streak of 3", async () => {
    vi.setSystemTime(new Date(NOW));

    const res = await agent.get("/api/stats/summary");

    expect(res.body.longestStreak).toBe(3);
  });

  it("puts one attempt on each of the local dates 03-07, 03-08 and 03-09 in attemptsLast7Days", async () => {
    vi.setSystemTime(new Date(NOW));

    const res = await agent.get("/api/stats/summary");

    expect(res.body.attemptsLast7Days).toEqual([
      { date: "2026-03-03", count: 0 },
      { date: "2026-03-04", count: 0 },
      { date: "2026-03-05", count: 0 },
      { date: "2026-03-06", count: 0 },
      { date: "2026-03-07", count: 1 },
      { date: "2026-03-08", count: 1 },
      { date: "2026-03-09", count: 1 },
    ]);
  });
});
