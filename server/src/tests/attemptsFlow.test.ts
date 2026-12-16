import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { Problem } from "../models/Problem";
import { buildAttemptWrite, loadProblemForAttempt, loadUserTimezone, writeAttempt } from "../services/problems";
import { clearCollections, startTestDatabase, stopTestDatabase, testConfig } from "./helpers";

// Time is controlled with fake timers that only fake Date, so the database driver's own timers keep working.
// Every test stays within the 7 day lifetime of the login cookie.

const app = createApp(testConfig);
const CREATED = 201;
const CONFLICT = 409;
const IST_MORNING = "2026-12-16T10:00:00+05:30"; // 04:30Z

const twoSum = { title: "Two Sum", difficulty: "easy" };
const solvedAlone = { outcome: "solved_alone", timeMinutes: 10, confidence: 5 } as const;

type Agent = ReturnType<typeof request.agent>;

function setTime(iso: string): void {
  vi.setSystemTime(new Date(iso));
}

async function signUp(email = "ada@example.com"): Promise<{ agent: Agent; userId: string }> {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/register").send({ email, password: "correct-horse" });
  return { agent, userId: res.body.id as string };
}

async function createdId(agent: Agent, body: object = twoSum): Promise<string> {
  const res = await agent.post("/api/problems").send(body);
  expect(res.status).toBe(CREATED);
  return res.body.id as string;
}

function logAttempt(agent: Agent, id: string, body: object = solvedAlone): request.Test {
  return agent.post(`/api/problems/${id}/attempts`).send(body);
}

function detailPaths(res: request.Response): string[] {
  return (res.body.error.details as { path: string }[]).map((detail) => detail.path);
}

beforeAll(startTestDatabase);
afterAll(stopTestDatabase);
beforeEach(async () => {
  await clearCollections();
  vi.useFakeTimers({ toFake: ["Date"] });
  setTime(IST_MORNING);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("attempts flow", () => {
  it("a first attempt sets the schedule and takes the version to 1", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    const res = await logAttempt(agent, id);

    expect(res.status).toBe(CREATED);
    expect(res.body).toMatchObject({
      ease: 2.6,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: "2026-12-16T18:30:00.000Z",
      lastReviewedAt: "2026-12-16T04:30:00.000Z",
      version: 1,
    });
    expect(res.body.attempts).toHaveLength(1);
    expect(res.body.attempts[0]).toMatchObject({ attemptedAt: "2026-12-16T04:30:00.000Z", quality: 5 });
  });

  it("a scheduled review advances repetitions and the interval", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);
    await logAttempt(agent, id);

    setTime("2026-12-17T09:00:00+05:30"); // the due date
    const res = await logAttempt(agent, id);

    expect(res.status).toBe(CREATED);
    expect(res.body).toMatchObject({
      ease: 2.7,
      intervalDays: 6,
      repetitions: 2,
      nextReviewAt: "2026-12-22T18:30:00.000Z",
      lastReviewedAt: "2026-12-17T03:30:00.000Z",
      version: 2,
    });
    expect(res.body.attempts).toHaveLength(2);
  });

  it("extra practice that passes stores the attempt, leaves the schedule alone and still bumps the version", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);
    const first = await logAttempt(agent, id);

    setTime("2026-12-16T15:00:00+05:30"); // same day, before it is due
    const res = await logAttempt(agent, id);

    expect(res.status).toBe(CREATED);
    expect(res.body).toMatchObject({
      ease: first.body.ease,
      intervalDays: first.body.intervalDays,
      repetitions: first.body.repetitions,
      nextReviewAt: first.body.nextReviewAt,
      lastReviewedAt: first.body.lastReviewedAt,
      version: 2,
    });
    expect(res.body.attempts).toHaveLength(2);
    expect(res.body.attempts[0].attemptedAt).toBe("2026-12-16T09:30:00.000Z");
  });

  it("a failed attempt resets repetitions to 0 and the interval to 1, keeping the ease", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);
    await logAttempt(agent, id);
    setTime("2026-12-17T09:00:00+05:30");
    const second = await logAttempt(agent, id);
    expect(second.body).toMatchObject({ repetitions: 2, intervalDays: 6 });

    setTime("2026-12-23T00:30:00+05:30"); // the due date, just after local midnight
    const res = await logAttempt(agent, id, { outcome: "failed", timeMinutes: 10, confidence: 4 });

    expect(res.status).toBe(CREATED);
    expect(res.body).toMatchObject({
      ease: 2.7,
      intervalDays: 1,
      repetitions: 0,
      nextReviewAt: "2026-12-23T18:30:00.000Z",
      version: 3,
    });
    expect(res.body.attempts[0].quality).toBe(1);
  });

  it.each([
    ["confidence 6", { ...solvedAlone, confidence: 6 }, "confidence"],
    ["timeMinutes 0", { ...solvedAlone, timeMinutes: 0 }, "timeMinutes"],
    ["attemptedAt in the body", { ...solvedAlone, attemptedAt: "2026-12-01T00:00:00Z" }, "attemptedAt"],
    ["an unknown field", { ...solvedAlone, bogus: true }, "bogus"],
  ])("rejects %s with 400 and writes nothing", async (_name, body, path) => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    const res = await logAttempt(agent, id, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(detailPaths(res)).toEqual([path]);
    const stored = await Problem.findById(id).lean();
    expect(stored?.attempts).toHaveLength(0);
    expect(stored?.version).toBe(0);
  });

  it("returns 404 for another user's problem and leaves it unchanged", async () => {
    const ada = await signUp("ada@example.com");
    const grace = await signUp("grace@example.com");
    const id = await createdId(ada.agent);

    const res = await logAttempt(grace.agent, id);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    const stored = await Problem.findById(id).lean();
    expect(stored?.attempts).toHaveLength(0);
    expect(stored?.version).toBe(0);
  });

  it("firstAttempt on create returns version 1 with a schedule", async () => {
    const { agent } = await signUp();

    const res = await agent.post("/api/problems").send({ ...twoSum, firstAttempt: solvedAlone });

    expect(res.status).toBe(CREATED);
    expect(res.body).toMatchObject({
      version: 1,
      ease: 2.6,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: "2026-12-16T18:30:00.000Z",
      lastReviewedAt: "2026-12-16T04:30:00.000Z",
    });
    expect(res.body.attempts).toHaveLength(1);
  });
});

describe("attempts flow: concurrency", () => {
  it("rejects a conditional update made with a stale version with 409, deterministically", async () => {
    const { agent, userId } = await signUp();
    const id = await createdId(agent);
    const stale = await loadProblemForAttempt(userId, id); // read at version 0
    const timezone = await loadUserTimezone(userId);
    const staleWrite = buildAttemptWrite(stale, timezone, solvedAlone, new Date());

    await logAttempt(agent, id); // the problem moves on to version 1

    await expect(writeAttempt(userId, id, stale.version, staleWrite)).rejects.toMatchObject({
      code: "CONFLICT",
      status: CONFLICT,
      message: "Problem changed, retry",
    });
    const stored = await Problem.findById(id).lean();
    expect(stored?.attempts).toHaveLength(1);
    expect(stored?.version).toBe(1);
  });

  it("keeps attempts.length equal to version equal to the number of successes when attempts race", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);
    const requests = 8;

    const responses = await Promise.all(Array.from({ length: requests }, () => logAttempt(agent, id)));

    const successes = responses.filter((res) => res.status === CREATED);
    const conflicts = responses.filter((res) => res.status === CONFLICT);
    expect(successes.length + conflicts.length).toBe(requests);
    expect(successes.length).toBeGreaterThanOrEqual(1);
    for (const res of conflicts) {
      expect(res.body.error).toEqual({ code: "CONFLICT", message: "Problem changed, retry" });
    }

    const stored = await Problem.findById(id).lean();
    expect(stored?.attempts).toHaveLength(successes.length);
    expect(stored?.version).toBe(successes.length);

    const versions = successes.map((res) => res.body.version as number).sort((a, b) => a - b);
    expect(versions).toEqual(Array.from({ length: successes.length }, (_, index) => index + 1));
  });
});
