import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { Problem } from "../models/Problem";
import { clearCollections, startTestDatabase, stopTestDatabase, testConfig } from "./helpers";

// The HTTP route's 409 when the problem changes between its read and its conditional write.
// The conflict is made on purpose, not by timing: the first findOneAndUpdate is wrapped so that, just before the
// real conditional write runs, another change bumps the problem's version.
// Time is controlled with fake timers that only fake Date, so the database driver's own timers keep working.

const app = createApp(testConfig);
const CREATED = 201;
const CONFLICT = 409;

const twoSum = { title: "Two Sum", difficulty: "easy" };
const solvedAlone = { outcome: "solved_alone", timeMinutes: 10, confidence: 5 } as const;

type Agent = ReturnType<typeof request.agent>;

async function signUp(): Promise<Agent> {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send({ email: "ada@example.com", password: "correct-horse" });
  return agent;
}

async function createdId(agent: Agent): Promise<string> {
  const res = await agent.post("/api/problems").send(twoSum);
  expect(res.status).toBe(CREATED);
  return res.body.id as string;
}

function logAttempt(agent: Agent, id: string): request.Test {
  return agent.post(`/api/problems/${id}/attempts`).send(solvedAlone);
}

/** The next conditional write finds the version already moved on by one, as if another request got in first. */
function interfereWithNextWrite(id: string): void {
  const realWrite = Problem.findOneAndUpdate.bind(Problem) as (...args: unknown[]) => { lean: () => Promise<unknown> };
  vi.spyOn(Problem, "findOneAndUpdate").mockImplementationOnce(((...args: unknown[]) => ({
    lean: async () => {
      await Problem.updateOne({ _id: id }, { $inc: { version: 1 } });
      return realWrite(...args).lean();
    },
  })) as never);
}

beforeAll(startTestDatabase);
afterAll(stopTestDatabase);
beforeEach(async () => {
  await clearCollections();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-16T04:30:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("POST /api/problems/:id/attempts: a change between the read and the write", () => {
  it("answers 409 with the CONFLICT envelope 'Problem changed, retry'", async () => {
    const agent = await signUp();
    const id = await createdId(agent);
    interfereWithNextWrite(id);

    const res = await logAttempt(agent, id);

    expect(res.status).toBe(CONFLICT);
    expect(res.body).toEqual({ error: { code: "CONFLICT", message: "Problem changed, retry" } });
  });

  it("appends nothing for the request that lost: only the other change is stored", async () => {
    const agent = await signUp();
    const id = await createdId(agent);
    interfereWithNextWrite(id);

    await logAttempt(agent, id);

    const stored = await Problem.findById(id).lean();
    expect(stored?.attempts).toHaveLength(0);
    expect(stored?.version).toBe(1);
  });

  it("lets the same request succeed when it is sent again", async () => {
    const agent = await signUp();
    const id = await createdId(agent);
    interfereWithNextWrite(id);
    await logAttempt(agent, id);

    const retry = await logAttempt(agent, id);

    expect(retry.status).toBe(CREATED);
    expect(retry.body.attempts).toHaveLength(1);
    expect(retry.body.version).toBe(2);
  });
});
