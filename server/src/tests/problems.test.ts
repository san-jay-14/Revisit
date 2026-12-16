import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { Problem } from "../models/Problem";
import { clearCollections, startTestDatabase, stopTestDatabase, testConfig } from "./helpers";

const app = createApp(testConfig);
const UNKNOWN_ID = "64b7f0c2a1b2c3d4e5f60718";

const twoSum = { title: "Two Sum", difficulty: "easy" };

type Agent = ReturnType<typeof request.agent>;

async function signUp(email = "ada@example.com"): Promise<{ agent: Agent; userId: string }> {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/register").send({ email, password: "correct-horse" });
  return { agent, userId: res.body.id as string };
}

async function createProblem(agent: Agent, body: object = twoSum): Promise<request.Response> {
  return agent.post("/api/problems").send(body);
}

async function createdId(agent: Agent, body: object = twoSum): Promise<string> {
  const res = await createProblem(agent, body);
  expect(res.status).toBe(201);
  return res.body.id as string;
}

function attempt(attemptedAt: string) {
  return { attemptedAt: new Date(attemptedAt), outcome: "solved_alone", timeMinutes: 10, confidence: 5, quality: 5 };
}

function detailPaths(res: request.Response): string[] {
  return (res.body.error.details as { path: string }[]).map((detail) => detail.path);
}

beforeAll(startTestDatabase);
afterAll(stopTestDatabase);
beforeEach(clearCollections);

describe("authentication", () => {
  it.each([
    ["get", "/api/problems"],
    ["post", "/api/problems"],
    ["get", `/api/problems/${UNKNOWN_ID}`],
    ["patch", `/api/problems/${UNKNOWN_ID}`],
    ["delete", `/api/problems/${UNKNOWN_ID}`],
  ] as const)("%s %s returns 401 without a cookie", async (method, path) => {
    const res = await request(app)[method](path);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
  });
});

describe("Problem indexes", () => {
  it("has the userId + nextReviewAt index and the unique partial userId + url index", async () => {
    const indexes = await Problem.collection.indexes();

    expect(indexes).toContainEqual(expect.objectContaining({ key: { userId: 1, nextReviewAt: 1 } }));
    expect(indexes).toContainEqual(
      expect.objectContaining({
        key: { userId: 1, url: 1 },
        unique: true,
        partialFilterExpression: { url: { $type: "string" } },
      }),
    );
  });
});

describe("POST /api/problems", () => {
  it("creates a problem with the spec defaults", async () => {
    const { agent, userId } = await signUp();

    const res = await createProblem(agent);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      userId,
      title: "Two Sum",
      platform: "other",
      difficulty: "easy",
      topics: [],
      ease: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: null,
      lastReviewedAt: null,
      version: 0,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
      attempts: [],
    });
    expect(res.body).not.toHaveProperty("url");
    expect(res.body).not.toHaveProperty("notes");
  });

  it("stores the given fields, normalizing title, url and topics", async () => {
    const { agent } = await signUp();

    const res = await createProblem(agent, {
      title: "  Longest Substring  ",
      url: "HTTPS://LeetCode.com/problems/longest-substring/?envType=x#description",
      platform: "leetcode",
      difficulty: "medium",
      topics: [" Sliding Window", "STRINGS", "sliding window"],
      notes: "  keep spaces  ",
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      title: "Longest Substring",
      url: "https://leetcode.com/problems/longest-substring?envType=x",
      platform: "leetcode",
      difficulty: "medium",
      topics: ["sliding window", "strings"],
      notes: "  keep spaces  ",
    });
  });

  it("accepts exactly 8 topics, a 30 character topic, and 9 topics that collapse to 8", async () => {
    const { agent } = await signUp();
    const eight = ["a", "b", "c", "d", "e", "f", "g", "h"];

    expect((await createProblem(agent, { ...twoSum, topics: eight })).status).toBe(201);
    expect((await createProblem(agent, { ...twoSum, topics: ["x".repeat(30)] })).status).toBe(201);

    const collapsed = await createProblem(agent, { ...twoSum, topics: [...eight, "A", " a "] });
    expect(collapsed.status).toBe(201);
    expect(collapsed.body.topics).toEqual(eight);
  });

  it.each([
    ["a missing title", { difficulty: "easy" }, "title"],
    ["a blank title", { ...twoSum, title: "   " }, "title"],
    ["a title over 200 characters", { ...twoSum, title: "a".repeat(201) }, "title"],
    ["a missing difficulty", { title: "Two Sum" }, "difficulty"],
    ["an unknown difficulty", { ...twoSum, difficulty: "extreme" }, "difficulty"],
    ["an unknown platform", { ...twoSum, platform: "hackerearth" }, "platform"],
    ["more than 8 distinct topics", { ...twoSum, topics: "abcdefghi".split("") }, "topics"],
    ["a topic over 30 characters", { ...twoSum, topics: ["x".repeat(31)] }, "topics.0"],
    ["a blank topic", { ...twoSum, topics: ["dp", "  "] }, "topics.1"],
    ["topics that are not an array", { ...twoSum, topics: "dp" }, "topics"],
    ["a non-http url", { ...twoSum, url: "ftp://example.com/a" }, "url"],
    ["a javascript url", { ...twoSum, url: "javascript:alert(1)" }, "url"],
    ["a url that is not a url", { ...twoSum, url: "two sum" }, "url"],
    ["a non-string url", { ...twoSum, url: 5 }, "url"],
    ["a url over 500 characters", { ...twoSum, url: `https://example.com/${"a".repeat(500)}` }, "url"],
    ["notes over 5000 characters", { ...twoSum, notes: "n".repeat(5001) }, "notes"],
  ])("rejects %s with 400 VALIDATION_ERROR", async (_name, body, path) => {
    const { agent } = await signUp();

    const res = await createProblem(agent, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(path);
  });

  it("applies the 500 character limit to the normalized url", async () => {
    const { agent } = await signUp();
    const longButTrailingSlash = `https://example.com/${"a".repeat(480)}/`;
    const tooLongAfterNormalizing = `https://example.com/${"a".repeat(481)}/`;

    expect((await createProblem(agent, { ...twoSum, url: longButTrailingSlash })).status).toBe(201);
    expect((await createProblem(agent, { ...twoSum, url: `${tooLongAfterNormalizing}${"b".repeat(20)}` })).status).toBe(
      400,
    );
  });

  it.each(["firstAttempt", "attempts", "ease", "version", "userId", "id", "nextReviewAt", "bogus"])(
    "rejects the unknown or non-writable field %s",
    async (field) => {
      const { agent } = await signUp();

      const res = await createProblem(agent, { ...twoSum, [field]: 1 });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(detailPaths(res)).toEqual([field]);
    },
  );

  it("reports every unknown field", async () => {
    const { agent } = await signUp();

    const res = await createProblem(agent, { ...twoSum, bogus: 1, other: 2 });

    expect(detailPaths(res).sort()).toEqual(["bogus", "other"]);
  });

  it("returns 400 'Malformed JSON' for a broken body", async () => {
    const { agent } = await signUp();

    const res = await agent.post("/api/problems").set("Content-Type", "application/json").send('{"title": ');

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ code: "VALIDATION_ERROR", message: "Malformed JSON" });
  });
});

describe("duplicate urls", () => {
  const url = "https://leetcode.com/problems/two-sum";

  it("rejects a second problem with the same url with 409 CONFLICT", async () => {
    const { agent } = await signUp();
    await createProblem(agent, { ...twoSum, url });

    const res = await createProblem(agent, { ...twoSum, title: "Again", url });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
  });

  it.each([
    ["different host case", "HTTPS://LeetCode.COM/problems/two-sum"],
    ["a trailing slash", "https://leetcode.com/problems/two-sum/"],
    ["a fragment", "https://leetcode.com/problems/two-sum#solution"],
  ])("treats %s as the same url", async (_name, variant) => {
    const { agent } = await signUp();
    await createProblem(agent, { ...twoSum, url });

    const res = await createProblem(agent, { ...twoSum, url: variant });

    expect(res.status).toBe(409);
  });

  it("treats a different query string as a different url", async () => {
    const { agent } = await signUp();
    await createProblem(agent, { ...twoSum, url });

    const res = await createProblem(agent, { ...twoSum, url: `${url}?lang=py` });

    expect(res.status).toBe(201);
  });

  it("allows the same url for a different user", async () => {
    const ada = await signUp("ada@example.com");
    const grace = await signUp("grace@example.com");
    await createProblem(ada.agent, { ...twoSum, url });

    const res = await createProblem(grace.agent, { ...twoSum, url });

    expect(res.status).toBe(201);
  });

  it("allows any number of problems without a url", async () => {
    const { agent } = await signUp();

    expect((await createProblem(agent)).status).toBe(201);
    expect((await createProblem(agent)).status).toBe(201);
  });

  it("treats an empty string url as absent and never stores it", async () => {
    const { agent } = await signUp();

    const first = await createProblem(agent, { ...twoSum, url: "" });
    const second = await createProblem(agent, { ...twoSum, url: "   " });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(first.body).not.toHaveProperty("url");
    const stored = await Problem.findById(first.body.id).lean();
    expect(stored).not.toHaveProperty("url");
  });
});

describe("GET /api/problems/:id", () => {
  it("returns the problem", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent, { ...twoSum, topics: ["arrays"] });

    const res = await agent.get(`/api/problems/${id}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, title: "Two Sum", topics: ["arrays"], attempts: [] });
  });

  it("returns attempts newest first", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);
    await Problem.updateOne(
      { _id: id },
      {
        $push: {
          attempts: {
            $each: [attempt("2026-01-02T10:00:00Z"), attempt("2026-01-03T10:00:00Z"), attempt("2026-01-01T10:00:00Z")],
          },
        },
      },
    );

    const res = await agent.get(`/api/problems/${id}`);

    expect(res.body.attempts.map((a: { attemptedAt: string }) => a.attemptedAt)).toEqual([
      "2026-01-03T10:00:00.000Z",
      "2026-01-02T10:00:00.000Z",
      "2026-01-01T10:00:00.000Z",
    ]);
    expect(res.body.attempts[0]).toEqual({
      attemptedAt: "2026-01-03T10:00:00.000Z",
      outcome: "solved_alone",
      timeMinutes: 10,
      confidence: 5,
      quality: 5,
    });
  });

  it("returns 400 for a malformed id", async () => {
    const { agent } = await signUp();

    for (const id of ["abc", "123456789012", "64b7f0c2a1b2c3d4e5f6071"]) {
      const res = await agent.get(`/api/problems/${id}`);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(detailPaths(res)).toEqual(["id"]);
    }
  });

  it("returns 404 NOT_FOUND for a well-formed id that does not exist", async () => {
    const { agent } = await signUp();

    const res = await agent.get(`/api/problems/${UNKNOWN_ID}`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});

describe("ownership", () => {
  it("returns 404, not 403, when another user reads, changes or deletes a problem, and leaves it intact", async () => {
    const ada = await signUp("ada@example.com");
    const grace = await signUp("grace@example.com");
    const id = await createdId(ada.agent);

    const read = await grace.agent.get(`/api/problems/${id}`);
    const patch = await grace.agent.patch(`/api/problems/${id}`).send({ title: "Hijacked" });
    const remove = await grace.agent.delete(`/api/problems/${id}`);

    for (const res of [read, patch, remove]) {
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    }
    const intact = await ada.agent.get(`/api/problems/${id}`);
    expect(intact.status).toBe(200);
    expect(intact.body.title).toBe("Two Sum");
  });

  it("gives another user the same 404 as for a problem that does not exist", async () => {
    const ada = await signUp("ada@example.com");
    const grace = await signUp("grace@example.com");
    const id = await createdId(ada.agent);

    const foreign = await grace.agent.get(`/api/problems/${id}`);
    const missing = await grace.agent.get(`/api/problems/${UNKNOWN_ID}`);

    expect(foreign.body).toEqual(missing.body);
  });

  it("never lists another user's problems", async () => {
    const ada = await signUp("ada@example.com");
    const grace = await signUp("grace@example.com");
    await createProblem(ada.agent);

    const res = await grace.agent.get("/api/problems");

    expect(res.body).toMatchObject({ items: [], total: 0 });
  });
});

describe("PATCH /api/problems/:id", () => {
  it("updates every allowed field, normalizing as on create", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    const res = await agent.patch(`/api/problems/${id}`).send({
      title: "  Three Sum ",
      url: "HTTPS://Example.com/three-sum/",
      platform: "codeforces",
      difficulty: "hard",
      topics: ["Two Pointers", "two pointers", "Arrays"],
      notes: "revisit",
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id,
      title: "Three Sum",
      url: "https://example.com/three-sum",
      platform: "codeforces",
      difficulty: "hard",
      topics: ["two pointers", "arrays"],
      notes: "revisit",
    });
  });

  it("changes only the fields sent", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent, { ...twoSum, topics: ["arrays"], notes: "keep" });

    const res = await agent.patch(`/api/problems/${id}`).send({ difficulty: "medium" });

    expect(res.body).toMatchObject({ title: "Two Sum", difficulty: "medium", topics: ["arrays"], notes: "keep" });
  });

  it("removes the url when it is set to an empty string", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent, { ...twoSum, url: "https://example.com/a" });

    const res = await agent.patch(`/api/problems/${id}`).send({ url: "" });

    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty("url");
    expect(await Problem.findById(id).lean()).not.toHaveProperty("url");
    expect((await createProblem(agent, { ...twoSum, url: "https://example.com/a" })).status).toBe(201);
  });

  it("returns 409 when the new url belongs to another of the user's problems", async () => {
    const { agent } = await signUp();
    await createProblem(agent, { ...twoSum, url: "https://example.com/a" });
    const id = await createdId(agent, { ...twoSum, url: "https://example.com/b" });

    const res = await agent.patch(`/api/problems/${id}`).send({ url: "https://EXAMPLE.com/a/" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
  });

  it("allows setting a problem's own url again", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent, { ...twoSum, url: "https://example.com/a" });

    const res = await agent.patch(`/api/problems/${id}`).send({ url: "https://example.com/a/" });

    expect(res.status).toBe(200);
  });

  it("rejects an empty body with 400", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    const res = await agent.patch(`/api/problems/${id}`).send({});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it.each([
    "bogus",
    "attempts",
    "ease",
    "intervalDays",
    "repetitions",
    "nextReviewAt",
    "lastReviewedAt",
    "version",
    "userId",
    "id",
    "firstAttempt",
  ])("rejects the unknown or non-writable field %s", async (field) => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    const res = await agent.patch(`/api/problems/${id}`).send({ title: "Ok", [field]: 1 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(detailPaths(res)).toEqual([field]);
  });

  it.each([
    ["a blank title", { title: " " }, "title"],
    ["an unknown difficulty", { difficulty: "x" }, "difficulty"],
    ["more than 8 distinct topics", { topics: "abcdefghi".split("") }, "topics"],
    ["a non-http url", { url: "ftp://a.com" }, "url"],
  ])("rejects %s with 400", async (_name, body, path) => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    const res = await agent.patch(`/api/problems/${id}`).send(body);

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain(path);
  });

  it("leaves the schedule fields and version untouched", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);
    const nextReviewAt = new Date("2026-02-01T00:00:00Z");
    await Problem.updateOne({ _id: id }, { ease: 2.8, intervalDays: 16, repetitions: 3, nextReviewAt, version: 3 });

    const res = await agent.patch(`/api/problems/${id}`).send({ title: "Renamed" });

    expect(res.body).toMatchObject({
      ease: 2.8,
      intervalDays: 16,
      repetitions: 3,
      nextReviewAt: "2026-02-01T00:00:00.000Z",
      version: 3,
    });
  });

  it("returns 400 for a malformed id and 404 for an unknown one", async () => {
    const { agent } = await signUp();

    expect((await agent.patch("/api/problems/abc").send({ title: "x" })).status).toBe(400);
    expect((await agent.patch(`/api/problems/${UNKNOWN_ID}`).send({ title: "x" })).status).toBe(404);
  });
});

describe("DELETE /api/problems/:id", () => {
  it("deletes the problem and returns 204", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);

    const res = await agent.delete(`/api/problems/${id}`);

    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    expect((await agent.get(`/api/problems/${id}`)).status).toBe(404);
  });

  it("returns 404 when deleting twice, 404 for an unknown id and 400 for a malformed id", async () => {
    const { agent } = await signUp();
    const id = await createdId(agent);
    await agent.delete(`/api/problems/${id}`);

    expect((await agent.delete(`/api/problems/${id}`)).status).toBe(404);
    expect((await agent.delete(`/api/problems/${UNKNOWN_ID}`)).status).toBe(404);
    expect((await agent.delete("/api/problems/abc")).status).toBe(400);
  });
});

describe("GET /api/problems", () => {
  it("returns an empty page when the user has no problems", async () => {
    const { agent } = await signUp();

    const res = await agent.get("/api/problems");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], page: 1, pageSize: 20, total: 0 });
  });

  it("lists newest first and omits attempts, adding attemptCount and lastAttemptedAt", async () => {
    const { agent } = await signUp();
    const first = await createdId(agent, { ...twoSum, title: "First" });
    await createdId(agent, { ...twoSum, title: "Second" });
    await createdId(agent, { ...twoSum, title: "Third" });
    await Problem.updateOne(
      { _id: first },
      { $push: { attempts: { $each: [attempt("2026-01-01T10:00:00Z"), attempt("2026-01-05T10:00:00Z")] } } },
    );

    const res = await agent.get("/api/problems");

    expect(res.body.items.map((item: { title: string }) => item.title)).toEqual(["Third", "Second", "First"]);
    for (const item of res.body.items) expect(item).not.toHaveProperty("attempts");
    expect(res.body.items[0]).toMatchObject({ attemptCount: 0, lastAttemptedAt: null });
    expect(res.body.items[2]).toMatchObject({
      id: first,
      attemptCount: 2,
      lastAttemptedAt: "2026-01-05T10:00:00.000Z",
    });
  });

  it("pages through the results with a stable order and a correct total", async () => {
    const { agent } = await signUp();
    for (let n = 1; n <= 5; n += 1) await createProblem(agent, { ...twoSum, title: `P${n}` });

    const titles = async (page: number) => {
      const res = await agent.get(`/api/problems?page=${page}&pageSize=2`);
      expect(res.body).toMatchObject({ page, pageSize: 2, total: 5 });
      return res.body.items.map((item: { title: string }) => item.title);
    };

    expect(await titles(1)).toEqual(["P5", "P4"]);
    expect(await titles(2)).toEqual(["P3", "P2"]);
    expect(await titles(3)).toEqual(["P1"]);
    expect(await titles(4)).toEqual([]);
  });

  it("filters by topic, normalizing the query value", async () => {
    const { agent } = await signUp();
    await createProblem(agent, { ...twoSum, title: "A", topics: ["dp", "graphs"] });
    await createProblem(agent, { ...twoSum, title: "B", topics: ["arrays"] });

    const res = await agent.get("/api/problems?topic=%20DP%20");

    expect(res.body.items.map((item: { title: string }) => item.title)).toEqual(["A"]);
    expect(res.body.total).toBe(1);
  });

  it("filters by difficulty and by platform", async () => {
    const { agent } = await signUp();
    await createProblem(agent, { title: "A", difficulty: "easy", platform: "leetcode" });
    await createProblem(agent, { title: "B", difficulty: "hard", platform: "leetcode" });
    await createProblem(agent, { title: "C", difficulty: "hard", platform: "codeforces" });

    const hard = await agent.get("/api/problems?difficulty=hard");
    const leetcode = await agent.get("/api/problems?platform=leetcode");
    const both = await agent.get("/api/problems?difficulty=hard&platform=leetcode");

    expect(hard.body.total).toBe(2);
    expect(leetcode.body.total).toBe(2);
    expect(both.body.items.map((item: { title: string }) => item.title)).toEqual(["B"]);
  });

  it("searches titles case insensitively", async () => {
    const { agent } = await signUp();
    await createProblem(agent, { ...twoSum, title: "Two Sum" });
    await createProblem(agent, { ...twoSum, title: "Merge Intervals" });

    const res = await agent.get("/api/problems?q=TWO");

    expect(res.body.items.map((item: { title: string }) => item.title)).toEqual(["Two Sum"]);
  });

  it("treats regex characters in q literally", async () => {
    const { agent } = await signUp();
    await createProblem(agent, { ...twoSum, title: "Plain title" });
    await createProblem(agent, { ...twoSum, title: "Weird a.*b (v2)" });

    expect((await agent.get("/api/problems?q=.*")).body.total).toBe(1);
    expect((await agent.get(`/api/problems?q=${encodeURIComponent("(v2)")}`)).body.total).toBe(1);
    const unbalanced = await agent.get(`/api/problems?q=${encodeURIComponent("(")}`);
    expect(unbalanced.status).toBe(200);
    expect(unbalanced.body.total).toBe(1);
    expect((await agent.get(`/api/problems?q=${encodeURIComponent("[")}`)).body.total).toBe(0);
  });

  it("combines filters with the user's scope", async () => {
    const ada = await signUp("ada@example.com");
    const grace = await signUp("grace@example.com");
    await createProblem(ada.agent, { ...twoSum, title: "Two Sum", topics: ["arrays"] });
    await createProblem(grace.agent, { ...twoSum, title: "Two Sum", topics: ["arrays"] });

    const res = await ada.agent.get("/api/problems?topic=arrays&difficulty=easy&q=two");

    expect(res.body.total).toBe(1);
    expect(res.body.items[0].userId).toBe(ada.userId);
  });

  it("ignores an empty q or topic", async () => {
    const { agent } = await signUp();
    await createProblem(agent);

    const res = await agent.get("/api/problems?q=&topic=");

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
  });

  it("accepts the largest allowed pageSize", async () => {
    const { agent } = await signUp();

    const res = await agent.get("/api/problems?pageSize=100");

    expect(res.status).toBe(200);
    expect(res.body.pageSize).toBe(100);
  });

  it.each([
    ["page=0"],
    ["page=-1"],
    ["page=abc"],
    ["page=1.5"],
    ["pageSize=0"],
    ["pageSize=101"],
    ["pageSize=abc"],
    ["difficulty=extreme"],
    ["platform=nowhere"],
    [`q=${"a".repeat(201)}`],
  ])("rejects the query %s with 400 VALIDATION_ERROR", async (query) => {
    const { agent } = await signUp();

    const res = await agent.get(`/api/problems?${query}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("responses never expose internals", () => {
  it("contains no _id, __v or passwordHash in create, get, list, patch or errors", async () => {
    const { agent } = await signUp();
    const created = await createProblem(agent, { ...twoSum, url: "https://example.com/a" });
    const id = created.body.id as string;
    const responses = [
      created,
      await agent.get(`/api/problems/${id}`),
      await agent.get("/api/problems"),
      await agent.patch(`/api/problems/${id}`).send({ title: "Renamed" }),
      await agent.get(`/api/problems/${UNKNOWN_ID}`),
      await createProblem(agent, { ...twoSum, url: "https://example.com/a" }),
    ];

    for (const res of responses) {
      const text = JSON.stringify(res.body);
      expect(text).not.toContain('"_id"');
      expect(text).not.toContain("__v");
      expect(text).not.toContain("passwordHash");
    }
    expect(typeof created.body.id).toBe("string");
  });
});
