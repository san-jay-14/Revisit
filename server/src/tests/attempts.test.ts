import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { Problem } from "../models/Problem";
import { now } from "../services/clock";
import {
  buildAttemptWrite,
  loadProblemForAttempt,
  loadUserTimezone,
  writeAttempt,
  type AttemptTarget,
} from "../services/problems";
import { clearCollections, startTestDatabase, stopTestDatabase, testConfig } from "./helpers";

vi.mock("../services/clock", () => ({ now: vi.fn() }));

const app = createApp(testConfig);
const UNKNOWN_ID = "64b7f0c2a1b2c3d4e5f60718";
const IST_MORNING = "2026-12-16T10:00:00+05:30";

const twoSum = { title: "Two Sum", difficulty: "easy" };
const solvedAlone = { outcome: "solved_alone", timeMinutes: 10, confidence: 5 } as const;

type Agent = ReturnType<typeof request.agent>;

function setNow(iso: string): void {
  vi.mocked(now).mockReturnValue(new Date(iso));
}

async function signUp(email = "ada@example.com", timezone?: string): Promise<{ agent: Agent; userId: string }> {
  const agent = request.agent(app);
  const res = await agent
    .post("/api/auth/register")
    .send({ email, password: "correct-horse", ...(timezone && { timezone }) });
  return { agent, userId: res.body.id as string };
}

async function createdId(agent: Agent, body: object = twoSum): Promise<string> {
  const res = await agent.post("/api/problems").send(body);
  expect(res.status).toBe(201);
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
  setNow(IST_MORNING);
});

describe("POST /api/problems/:id/attempts: access", () => {
  it("returns 401 without a cookie", async () => {
    const res = await request(app).post(`/api/problems/${UNKNOWN_ID}/attempts`).send(solvedAlone);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("returns 404 for a problem that does not exist and 400 for a malformed id", async () => {
    const { agent } = await signUp();

    expect((await logAttempt(agent, UNKNOWN_ID)).status).toBe(404);
    expect((await logAttempt(agent, "abc")).status).toBe(400);
  });

  it("returns 404 for another user's problem and leaves it untouched", async () => {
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
});

describe("POST /api/problems/:id/attempts: scheduling", () => {
  it("stores the attempt and the computed schedule (spec row A) and returns 201", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    const res = await logAttempt(agent, id);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id,
      ease: 2.6,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: "2026-12-16T18:30:00.000Z",
      lastReviewedAt: "2026-12-16T04:30:00.000Z",
      version: 1,
    });
    expect(res.body.attempts).toEqual([
      {
        attemptedAt: "2026-12-16T04:30:00.000Z",
        outcome: "solved_alone",
        timeMinutes: 10,
        confidence: 5,
        quality: 5,
      },
    ]);
  });

  it("follows spec rows A, B, C and D through the API, newest attempt first", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    await logAttempt(agent, id);

    setNow("2026-12-17T09:00:00+05:30");
    const b = await logAttempt(agent, id);
    expect(b.body).toMatchObject({
      ease: 2.7,
      intervalDays: 6,
      repetitions: 2,
      nextReviewAt: "2026-12-22T18:30:00.000Z",
      version: 2,
    });

    setNow("2026-12-23T08:00:00+05:30");
    const c = await logAttempt(agent, id, { ...solvedAlone, confidence: 4 });
    expect(c.body).toMatchObject({
      ease: 2.8,
      intervalDays: 16,
      repetitions: 3,
      nextReviewAt: "2027-01-07T18:30:00.000Z",
      version: 3,
    });
    expect(c.body.attempts).toHaveLength(3);
    expect(c.body.attempts[0].attemptedAt).toBe("2026-12-23T02:30:00.000Z");
    expect(c.body.attempts[2].attemptedAt).toBe("2026-12-16T04:30:00.000Z");

    setNow("2027-01-08T10:00:00+05:30");
    const d = await logAttempt(agent, id, { outcome: "failed", timeMinutes: 10, confidence: 4 });
    expect(d.body).toMatchObject({
      ease: 2.8,
      intervalDays: 1,
      repetitions: 0,
      nextReviewAt: "2027-01-08T18:30:00.000Z",
      version: 4,
    });
    expect(d.body.attempts[0].quality).toBe(1);
  });

  it("stores an attempt but leaves the schedule alone for extra practice that passes", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);
    const first = await logAttempt(agent, id);

    setNow("2026-12-16T15:00:00+05:30");
    const res = await logAttempt(agent, id);

    expect(res.status).toBe(201);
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

  it("resets the schedule for extra practice that fails", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);
    await logAttempt(agent, id);
    setNow("2026-12-17T09:00:00+05:30");
    await logAttempt(agent, id);

    setNow("2026-12-19T09:00:00+05:30");
    const res = await logAttempt(agent, id, { outcome: "failed", timeMinutes: 10, confidence: 2 });

    expect(res.body).toMatchObject({
      ease: 2.7,
      intervalDays: 1,
      repetitions: 0,
      nextReviewAt: "2026-12-19T18:30:00.000Z",
      lastReviewedAt: "2026-12-19T03:30:00.000Z",
      version: 3,
    });
    expect(res.body.attempts[0].quality).toBe(0);
  });

  it("uses the user's timezone for the local day", async () => {
    const { agent } = await signUp("ny@example.com", "America/New_York");
    const id = await createdId(agent);
    setNow("2026-12-16T03:00:00Z"); // 22:00 on the 15th in New York

    const res = await logAttempt(agent, id);

    expect(res.body.nextReviewAt).toBe("2026-12-16T05:00:00.000Z"); // midnight on the 16th in New York
  });

  it("uses the problem's difficulty for the time target", async () => {
    const { agent } = await signUp();
    const hardAtTarget = await createdId(agent, { title: "Hard A", difficulty: "hard" });
    const hardOver = await createdId(agent, { title: "Hard B", difficulty: "hard" });
    const easyOver = await createdId(agent, { title: "Easy", difficulty: "easy" });

    const hard = await logAttempt(agent, hardAtTarget, { ...solvedAlone, timeMinutes: 60 });
    const slowHard = await logAttempt(agent, hardOver, { ...solvedAlone, timeMinutes: 61 });
    const slowEasy = await logAttempt(agent, easyOver, { ...solvedAlone, timeMinutes: 16 });

    expect(hard.body.attempts[0].quality).toBe(5);
    expect(slowHard.body.attempts[0].quality).toBe(4);
    expect(slowEasy.body.attempts[0].quality).toBe(4);
  });

  it("takes the attempt time from the clock, not from the request", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);
    setNow("2026-12-20T12:34:56.789Z");

    const res = await logAttempt(agent, id);

    expect(res.body.attempts[0].attemptedAt).toBe("2026-12-20T12:34:56.789Z");
  });

  it("stores the note when sent and omits it otherwise", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    const withNote = await logAttempt(agent, id, { ...solvedAlone, note: "used a hash map" });
    expect(withNote.body.attempts[0].note).toBe("used a hash map");

    setNow("2026-12-17T09:00:00+05:30");
    const without = await logAttempt(agent, id);
    expect(without.body.attempts[0]).not.toHaveProperty("note");
  });
});

describe("POST /api/problems/:id/attempts: validation", () => {
  it.each([
    ["1 minute", { timeMinutes: 1 }],
    ["600 minutes", { timeMinutes: 600 }],
    ["confidence 1", { confidence: 1 }],
    ["confidence 5", { confidence: 5 }],
    ["a 1000 character note", { note: "n".repeat(1000) }],
  ])("accepts %s", async (_name, override) => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    const res = await logAttempt(agent, id, { ...solvedAlone, ...override });

    expect(res.status).toBe(201);
  });

  it.each([
    ["a missing outcome", { timeMinutes: 10, confidence: 5 }, "outcome"],
    ["an unknown outcome", { ...solvedAlone, outcome: "gave_up" }, "outcome"],
    ["a missing timeMinutes", { outcome: "solved_alone", confidence: 5 }, "timeMinutes"],
    ["0 minutes", { ...solvedAlone, timeMinutes: 0 }, "timeMinutes"],
    ["601 minutes", { ...solvedAlone, timeMinutes: 601 }, "timeMinutes"],
    ["fractional minutes", { ...solvedAlone, timeMinutes: 1.5 }, "timeMinutes"],
    ["minutes as a string", { ...solvedAlone, timeMinutes: "10" }, "timeMinutes"],
    ["a missing confidence", { outcome: "solved_alone", timeMinutes: 10 }, "confidence"],
    ["confidence 0", { ...solvedAlone, confidence: 0 }, "confidence"],
    ["confidence 6", { ...solvedAlone, confidence: 6 }, "confidence"],
    ["fractional confidence", { ...solvedAlone, confidence: 2.5 }, "confidence"],
    ["a note over 1000 characters", { ...solvedAlone, note: "n".repeat(1001) }, "note"],
    ["a non-string note", { ...solvedAlone, note: 5 }, "note"],
  ])("rejects %s with 400 and writes nothing", async (_name, body, path) => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    const res = await logAttempt(agent, id, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(path);
    const stored = await Problem.findById(id).lean();
    expect(stored?.attempts).toHaveLength(0);
    expect(stored?.version).toBe(0);
  });

  it.each(["attemptedAt", "quality", "version", "userId", "ease", "bogus"])(
    "rejects the extra field %s with 400",
    async (field) => {
      const { agent } = await signUp();
      const id = await createdId(agent);

      const res = await logAttempt(agent, id, { ...solvedAlone, [field]: "2020-01-01T00:00:00Z" });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(detailPaths(res)).toEqual([field]);
      expect((await Problem.findById(id).lean())?.attempts).toHaveLength(0);
    },
  );

  it("rejects an empty body", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    const res = await logAttempt(agent, id, {});

    expect(res.status).toBe(400);
  });

  it("returns 400 'Malformed JSON' for a broken body", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    const res = await agent
      .post(`/api/problems/${id}/attempts`)
      .set("Content-Type", "application/json")
      .send('{"outcome": ');

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ code: "VALIDATION_ERROR", message: "Malformed JSON" });
  });

  it("never exposes _id, __v or passwordHash", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    const res = await logAttempt(agent, id);

    const text = JSON.stringify(res.body);
    expect(text).not.toContain('"_id"');
    expect(text).not.toContain("__v");
    expect(text).not.toContain("passwordHash");
  });
});

describe("POST /api/problems with firstAttempt", () => {
  function createWithFirstAttempt(agent: Agent, firstAttempt: unknown, problem: object = twoSum): request.Test {
    return agent.post("/api/problems").send({ ...problem, firstAttempt });
  }

  it("creates the problem with the attempt, the computed schedule and version 1", async () => {
    const { agent } = await signUp();

    const res = await createWithFirstAttempt(agent, { ...solvedAlone, note: "easy win" });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      title: "Two Sum",
      ease: 2.6,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: "2026-12-16T18:30:00.000Z",
      lastReviewedAt: "2026-12-16T04:30:00.000Z",
      version: 1,
    });
    expect(res.body.attempts).toEqual([
      {
        attemptedAt: "2026-12-16T04:30:00.000Z",
        outcome: "solved_alone",
        timeMinutes: 10,
        confidence: 5,
        note: "easy win",
        quality: 5,
      },
    ]);
    const stored = await Problem.findById(res.body.id).lean();
    expect(stored?.attempts).toHaveLength(1);
    expect(stored?.version).toBe(1);
  });

  it.each([
    ["failed", { outcome: "failed", timeMinutes: 10, confidence: 4 }, { quality: 1, ease: 2.5, repetitions: 0 }],
    [
      "solved with hints, low confidence",
      { outcome: "solved_with_hints", timeMinutes: 12, confidence: 3 },
      { quality: 2, ease: 2.5, repetitions: 0 },
    ],
    [
      "solved with hints, confident",
      { outcome: "solved_with_hints", timeMinutes: 12, confidence: 4 },
      { quality: 3, ease: 2.36, repetitions: 1 },
    ],
  ])("schedules a %s first attempt like the spec examples", async (_name, firstAttempt, expected) => {
    const { agent } = await signUp();

    const res = await createWithFirstAttempt(agent, firstAttempt);

    expect(res.status).toBe(201);
    expect(res.body.attempts[0].quality).toBe(expected.quality);
    expect(res.body).toMatchObject({
      ease: expected.ease,
      intervalDays: 1,
      repetitions: expected.repetitions,
      nextReviewAt: "2026-12-16T18:30:00.000Z",
      version: 1,
    });
  });

  it("uses the new problem's difficulty and the user's timezone", async () => {
    const { agent } = await signUp("ny@example.com", "America/New_York");
    setNow("2026-12-16T03:00:00Z");

    const res = await createWithFirstAttempt(agent, { ...solvedAlone, timeMinutes: 61 }, { title: "H", difficulty: "hard" });

    expect(res.body.attempts[0].quality).toBe(4);
    expect(res.body.nextReviewAt).toBe("2026-12-16T05:00:00.000Z");
  });

  it("keeps a problem created without firstAttempt unscheduled at version 0", async () => {
    const { agent } = await signUp();

    const res = await agent.post("/api/problems").send(twoSum);

    expect(res.body).toMatchObject({ attempts: [], nextReviewAt: null, lastReviewedAt: null, version: 0 });
  });

  it.each([
    ["a missing outcome", { timeMinutes: 10, confidence: 5 }, "firstAttempt.outcome"],
    ["confidence out of range", { ...solvedAlone, confidence: 6 }, "firstAttempt.confidence"],
    ["a client-supplied attemptedAt", { ...solvedAlone, attemptedAt: "2020-01-01T00:00:00Z" }, "firstAttempt.attemptedAt"],
    ["a client-supplied quality", { ...solvedAlone, quality: 5 }, "firstAttempt.quality"],
    ["a non-object", "solved", "firstAttempt"],
  ])("rejects firstAttempt with %s with 400 and stores nothing", async (_name, firstAttempt, path) => {
    const { agent } = await signUp();

    const res = await createWithFirstAttempt(agent, firstAttempt);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(path);
    expect(await Problem.countDocuments()).toBe(0);
  });

  it("returns 409 for a duplicate url and stores no second problem", async () => {
    const { agent } = await signUp();
    const url = "https://leetcode.com/problems/two-sum";
    await agent.post("/api/problems").send({ ...twoSum, url });

    const res = await createWithFirstAttempt(agent, solvedAlone, { ...twoSum, url });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
    expect(await Problem.countDocuments()).toBe(1);
  });

  it("still rejects firstAttempt on PATCH", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    const res = await agent.patch(`/api/problems/${id}`).send({ title: "Ok", firstAttempt: solvedAlone });

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(["firstAttempt"]);
  });
});

describe("attempt service functions", () => {
  async function problemFixture() {
    const { agent, userId } = await signUp();
    const id = await createdId(agent);
    return { agent, userId, id };
  }

  async function writeFor(userId: string, target: AttemptTarget, attemptedAt: Date) {
    const timezone = await loadUserTimezone(userId);
    return buildAttemptWrite(target, timezone, solvedAlone, attemptedAt);
  }

  it("loadProblemForAttempt returns the state, difficulty and version", async () => {
    const { userId, id } = await problemFixture();

    const target = await loadProblemForAttempt(userId, id);

    expect(target).toEqual({
      difficulty: "easy",
      version: 0,
      state: { ease: 2.5, intervalDays: 0, repetitions: 0, nextReviewAt: null, lastReviewedAt: null },
    });
  });

  it("loadProblemForAttempt gives 404 for another user's problem", async () => {
    const { id } = await problemFixture();
    const grace = await signUp("grace@example.com");

    await expect(loadProblemForAttempt(grace.userId, id)).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
  });

  it("loadUserTimezone returns the user's timezone", async () => {
    const { userId } = await signUp("ny@example.com", "America/New_York");

    expect(await loadUserTimezone(userId)).toBe("America/New_York");
  });

  it("buildAttemptWrite is pure: the attempt time and quality come only from its arguments", async () => {
    const { userId, id } = await problemFixture();
    const target = await loadProblemForAttempt(userId, id);
    const attemptedAt = new Date("2026-12-16T04:30:00Z");

    const write = await writeFor(userId, target, attemptedAt);

    expect(write.attempt).toEqual({
      attemptedAt,
      outcome: "solved_alone",
      timeMinutes: 10,
      confidence: 5,
      quality: 5,
    });
    expect(write.schedule).toEqual({
      ease: 2.6,
      intervalDays: 1,
      repetitions: 1,
      nextReviewAt: new Date("2026-12-16T18:30:00Z"),
      lastReviewedAt: attemptedAt,
    });
    expect(now).not.toHaveBeenCalled();
  });

  it("writeAttempt rejects a second write made from the same version with 409 'Problem changed, retry'", async () => {
    const { userId, id } = await problemFixture();
    const first = await loadProblemForAttempt(userId, id);
    const second = await loadProblemForAttempt(userId, id);
    const writeOne = await writeFor(userId, first, new Date("2026-12-16T04:30:00Z"));
    const writeTwo = await writeFor(userId, second, new Date("2026-12-16T05:30:00Z"));

    await writeAttempt(userId, id, first.version, writeOne);
    const lost = writeAttempt(userId, id, second.version, writeTwo);

    await expect(lost).rejects.toMatchObject({ code: "CONFLICT", status: 409, message: "Problem changed, retry" });
    const stored = await Problem.findById(id).lean();
    expect(stored?.attempts).toHaveLength(1);
    expect(stored?.version).toBe(1);
  });

  it("two simultaneous writes from the same version: exactly one succeeds and one gets 409", async () => {
    const { userId, id } = await problemFixture();
    const target = await loadProblemForAttempt(userId, id);
    const writeOne = await writeFor(userId, target, new Date("2026-12-16T04:30:00Z"));
    const writeTwo = await writeFor(userId, target, new Date("2026-12-16T05:30:00Z"));

    const results = await Promise.allSettled([
      writeAttempt(userId, id, target.version, writeOne),
      writeAttempt(userId, id, target.version, writeTwo),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ code: "CONFLICT", status: 409 });
    const stored = await Problem.findById(id).lean();
    expect(stored?.attempts).toHaveLength(1);
    expect(stored?.version).toBe(1);
  });

  it("writeAttempt gives 409 when an attempt landed through the API after the read", async () => {
    const { agent, userId, id } = await problemFixture();
    const stale = await loadProblemForAttempt(userId, id);
    const write = await writeFor(userId, stale, new Date("2026-12-16T05:30:00Z"));
    await logAttempt(agent, id);

    await expect(writeAttempt(userId, id, stale.version, write)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("writeAttempt gives 404 when the problem was deleted after the read", async () => {
    const { userId, id } = await problemFixture();
    const target = await loadProblemForAttempt(userId, id);
    const write = await writeFor(userId, target, new Date("2026-12-16T04:30:00Z"));
    await Problem.deleteOne({ _id: id });

    await expect(writeAttempt(userId, id, target.version, write)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
  });

  it("writeAttempt gives 404, not 409, for another user's problem", async () => {
    const { userId, id } = await problemFixture();
    const grace = await signUp("grace@example.com");
    const target = await loadProblemForAttempt(userId, id);
    const write = await writeFor(userId, target, new Date("2026-12-16T04:30:00Z"));

    await expect(writeAttempt(grace.userId, id, target.version, write)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await Problem.findById(id).lean())?.attempts).toHaveLength(0);
  });
});
