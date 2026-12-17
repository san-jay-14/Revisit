// Smoke test for a running Revisit server. Usage: node scripts/smoke.mjs
// Start MongoDB and `npm run dev` first. Set BASE_URL to test another address.
// It creates throwaway users with emails starting "smoke-". Delete them afterwards
// in Compass with { email: /^smoke-/ }. Exits non-zero if any check fails.

const BASE = (process.env.BASE_URL ?? "http://localhost:5000").replace(/\/$/, "");
const RUN = Date.now().toString(36);

let passed = 0;
const failures = [];

function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
  } else {
    failures.push(detail ? `${name} (${detail})` : name);
    console.log(`FAIL  ${name}${detail ? `  [${detail}]` : ""}`);
  }
}

class Client {
  cookie = "";

  async call(method, path, body, { raw } = {}) {
    const headers = {};
    if (this.cookie) headers.cookie = this.cookie;
    let payload;
    if (raw !== undefined) {
      headers["content-type"] = "application/json";
      payload = raw;
    } else if (body !== undefined) {
      headers["content-type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const res = await fetch(`${BASE}/api${path}`, { method, headers, body: payload });
    const setCookies = res.headers.getSetCookie?.() ?? [];
    for (const line of setCookies) {
      const pair = line.split(";")[0];
      if (pair.startsWith("token=")) this.cookie = pair === "token=" ? "" : pair;
    }
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, json, text, setCookies };
  }
}

const GOOD_PASSWORD = "Smoke-pass-123";

async function register(client, label, extra = {}) {
  const email = `smoke-${RUN}-${label}@example.com`;
  const res = await client.call("POST", "/auth/register", { email, password: GOOD_PASSWORD, ...extra });
  return { email, res };
}

function isErrorEnvelope(json, code) {
  return json?.error?.code === code && typeof json.error.message === "string";
}

async function testAuth() {
  console.log("auth");
  const anon = new Client();

  let res = await anon.call("GET", "/auth/me");
  check("me without cookie is 401", res.status === 401 && isErrorEnvelope(res.json, "UNAUTHENTICATED"));

  const a = new Client();
  const { email, res: reg } = await register(a, "a", { timezone: "Asia/Kolkata" });
  check("register returns 201", reg.status === 201, String(reg.status));
  check("register body has id, email, timezone", !!reg.json?.id && reg.json?.email === email && reg.json?.timezone === "Asia/Kolkata");
  check("register body has no passwordHash", !/passwordHash|password_hash|\$2[aby]\$/.test(reg.text));
  check("register body has no _id or __v", !("_id" in (reg.json ?? {})) && !("__v" in (reg.json ?? {})));

  const cookieLine = reg.setCookies.find((line) => line.startsWith("token=")) ?? "";
  check("auth cookie is named token", cookieLine.startsWith("token="));
  check("auth cookie is HttpOnly", /;\s*HttpOnly/i.test(cookieLine));
  check("auth cookie is SameSite=Lax", /;\s*SameSite=Lax/i.test(cookieLine));
  check("auth cookie lasts 7 days", /Max-Age=604800|Expires=/i.test(cookieLine));

  res = await a.call("GET", "/auth/me");
  check("me with cookie is 200", res.status === 200 && res.json?.email === email);

  res = await new Client().call("POST", "/auth/register", { email, password: GOOD_PASSWORD });
  check("duplicate email is 409", res.status === 409 && isErrorEnvelope(res.json, "CONFLICT"));

  res = await new Client().call("POST", "/auth/register", { email: "not-an-email", password: GOOD_PASSWORD });
  check("bad email is 400 with details", res.status === 400 && isErrorEnvelope(res.json, "VALIDATION_ERROR") && Array.isArray(res.json.error.details));

  res = await new Client().call("POST", "/auth/register", { email: `smoke-${RUN}-short@example.com`, password: "short" });
  check("password under 8 characters is 400", res.status === 400);

  res = await new Client().call("POST", "/auth/register", { email: `smoke-${RUN}-long@example.com`, password: "x".repeat(73) });
  check("password over 72 characters is 400", res.status === 400);

  res = await new Client().call("POST", "/auth/register", { email: `smoke-${RUN}-tz@example.com`, password: GOOD_PASSWORD, timezone: "Mars/Olympus" });
  check("invalid timezone is 400", res.status === 400);

  const wrongPassword = await new Client().call("POST", "/auth/login", { email, password: "wrong-password-1" });
  const unknownEmail = await new Client().call("POST", "/auth/login", { email: `smoke-${RUN}-nobody@example.com`, password: "wrong-password-1" });
  check("wrong password is 401", wrongPassword.status === 401);
  check("unknown email is 401", unknownEmail.status === 401);
  check("wrong password and unknown email give the same message", wrongPassword.json?.error?.message === unknownEmail.json?.error?.message);

  const b = new Client();
  res = await b.call("POST", "/auth/login", { email, password: GOOD_PASSWORD });
  check("login is 200 and sets cookie", res.status === 200 && b.cookie.startsWith("token="));

  res = await b.call("POST", "/auth/logout");
  check("logout is 204", res.status === 204, String(res.status));
  res = await b.call("GET", "/auth/me");
  check("me after logout is 401", res.status === 401);

  res = await new Client().call("POST", "/auth/login", undefined, { raw: "{not json" });
  check("malformed JSON is 400 VALIDATION_ERROR", res.status === 400 && isErrorEnvelope(res.json, "VALIDATION_ERROR"));

  res = await new Client().call("GET", "/does-not-exist");
  check("unknown route is 404 NOT_FOUND", res.status === 404 && isErrorEnvelope(res.json, "NOT_FOUND"));

  for (const path of ["/problems", "/queue/today", "/stats/summary", "/stats/topics"]) {
    res = await new Client().call("GET", path);
    check(`GET ${path} without cookie is 401`, res.status === 401);
  }
}

const baseProblem = (suffix, extra = {}) => ({
  title: `Smoke problem ${suffix}`,
  difficulty: "easy",
  topics: ["arrays"],
  ...extra,
});

async function testProblems(client) {
  console.log("problems");
  let res = await client.call("POST", "/problems", baseProblem("1", { topics: [" Arrays ", "arrays", "Hash Map"], url: "HTTPS://Example.com/p/1/#frag" }));
  check("create problem is 201", res.status === 201, String(res.status));
  const problem = res.json;
  check("problem has id and no _id, __v", !!problem?.id && !("_id" in problem) && !("__v" in problem));
  check("topics are trimmed, lowercased and de-duplicated", JSON.stringify(problem?.topics) === JSON.stringify(["arrays", "hash map"]), JSON.stringify(problem?.topics));
  check("url is normalized", problem?.url === "https://example.com/p/1", String(problem?.url));
  check("new problem has default schedule", problem?.ease === 2.5 && problem?.repetitions === 0 && problem?.nextReviewAt === null && problem?.version === 0);

  res = await client.call("POST", "/problems", baseProblem("dup", { url: "https://example.com/p/1" }));
  check("duplicate url is 409", res.status === 409 && isErrorEnvelope(res.json, "CONFLICT"));

  res = await client.call("POST", "/problems", baseProblem("nourl1"));
  const res2 = await client.call("POST", "/problems", baseProblem("nourl2"));
  check("many problems without a url are allowed", res.status === 201 && res2.status === 201);

  res = await client.call("POST", "/problems", { title: "", difficulty: "easy" });
  check("empty title is 400", res.status === 400);
  res = await client.call("POST", "/problems", baseProblem("x", { surprise: true }));
  check("unknown field on create is 400", res.status === 400);
  res = await client.call("POST", "/problems", baseProblem("x", { topics: ["a", "b", "c", "d", "e", "f", "g", "h", "i"] }));
  check("more than 8 topics is 400", res.status === 400);
  res = await client.call("POST", "/problems", baseProblem("x", { url: "ftp://example.com/a" }));
  check("non-http url is 400", res.status === 400);

  res = await client.call("GET", `/problems/${problem.id}`);
  check("get problem is 200 with attempts array", res.status === 200 && Array.isArray(res.json?.attempts));
  res = await client.call("GET", "/problems/not-an-id");
  check("bad ObjectId is 400", res.status === 400 && isErrorEnvelope(res.json, "VALIDATION_ERROR"));
  res = await client.call("GET", "/problems/000000000000000000000000");
  check("unknown id is 404", res.status === 404);

  res = await client.call("PATCH", `/problems/${problem.id}`, { title: "Smoke problem renamed", difficulty: "medium" });
  check("patch changes title and difficulty", res.status === 200 && res.json?.title === "Smoke problem renamed" && res.json?.difficulty === "medium");
  res = await client.call("PATCH", `/problems/${problem.id}`, { ease: 1.3 });
  check("patch cannot set schedule fields", res.status === 400);
  res = await client.call("PATCH", `/problems/${problem.id}`, {});
  check("empty patch is 400", res.status === 400);
  res = await client.call("PATCH", `/problems/${problem.id}`, { url: "" });
  check("empty url clears the url", res.status === 200 && !("url" in res.json));

  res = await client.call("GET", "/problems?pageSize=101");
  check("pageSize 101 is 400", res.status === 400);
  res = await client.call("GET", "/problems?page=0");
  check("page 0 is 400", res.status === 400);
  res = await client.call("GET", "/problems?pageSize=2&page=1");
  check("list returns items, page, pageSize, total", res.status === 200 && Array.isArray(res.json?.items) && res.json.pageSize === 2 && res.json.page === 1 && res.json.total >= 3);
  check("list items have attemptCount and no attempts array", res.json?.items?.every((item) => typeof item.attemptCount === "number" && !("attempts" in item)));
  res = await client.call("GET", "/problems?q=renamed");
  check("title search finds the problem", res.json?.items?.some((item) => item.id === problem.id));
  res = await client.call("GET", "/problems?topic=HASH%20MAP&difficulty=medium");
  check("topic and difficulty filter combine", res.json?.items?.length === 1 && res.json.items[0].id === problem.id);
  res = await client.call("GET", "/problems?q=.*");
  check("regex characters in q are escaped", res.status === 200 && res.json?.total === 0);

  res = await client.call("DELETE", `/problems/${res2.json.id}`);
  check("delete problem is 204", res.status === 204);
  res = await client.call("GET", `/problems/${res2.json.id}`);
  check("deleted problem is 404", res.status === 404);

  return problem;
}

const attempt = (overrides = {}) => ({ outcome: "solved_alone", timeMinutes: 5, confidence: 5, ...overrides });

async function testAttempts(client) {
  console.log("attempts and scheduler");
  let res = await client.call("POST", "/problems", baseProblem("sched", { difficulty: "easy" }));
  const id = res.json.id;

  res = await client.call("POST", `/problems/${id}/attempts`, attempt({ attemptedAt: "2020-01-01T00:00:00Z" }));
  check("client-sent attemptedAt is 400", res.status === 400);
  res = await client.call("POST", `/problems/${id}/attempts`, attempt({ quality: 5 }));
  check("client-sent quality is 400", res.status === 400);
  res = await client.call("POST", `/problems/${id}/attempts`, attempt({ timeMinutes: 0 }));
  check("timeMinutes 0 is 400", res.status === 400);
  res = await client.call("POST", `/problems/${id}/attempts`, attempt({ timeMinutes: 601 }));
  check("timeMinutes 601 is 400", res.status === 400);
  res = await client.call("POST", `/problems/${id}/attempts`, attempt({ confidence: 6 }));
  check("confidence 6 is 400", res.status === 400);
  res = await client.call("POST", `/problems/${id}/attempts`, attempt({ outcome: "maybe" }));
  check("unknown outcome is 400", res.status === 400);
  res = await client.call("POST", `/problems/${id}/attempts`, attempt({ timeMinutes: 1.5 }));
  check("fractional timeMinutes is 400", res.status === 400);
  res = await client.call("GET", `/problems/${id}`);
  check("rejected attempts changed nothing", res.json?.version === 0 && res.json?.attempts?.length === 0);

  res = await client.call("POST", `/problems/${id}/attempts`, attempt());
  check("first attempt is 201", res.status === 201, String(res.status));
  check("first solved-alone attempt: repetitions 1, interval 1, ease 2.6", res.json?.repetitions === 1 && res.json?.intervalDays === 1 && res.json?.ease === 2.6, JSON.stringify({ r: res.json?.repetitions, i: res.json?.intervalDays, e: res.json?.ease }));
  check("version equals attempt count (1)", res.json?.version === 1 && res.json?.attempts?.length === 1);
  check("attempt has server-set time and quality 5", !!res.json?.attempts?.[0]?.attemptedAt && res.json.attempts[0].quality === 5);
  const firstNext = res.json?.nextReviewAt;
  check("nextReviewAt is set", typeof firstNext === "string");
  check("nextReviewAt is in the future", new Date(firstNext).getTime() > Date.now());

  res = await client.call("POST", `/problems/${id}/attempts`, attempt());
  check("same-day repeat is extra practice: schedule unchanged", res.status === 201 && res.json?.repetitions === 1 && res.json?.intervalDays === 1 && res.json?.ease === 2.6 && res.json?.nextReviewAt === firstNext);
  check("extra practice still stores the attempt and bumps version", res.json?.attempts?.length === 2 && res.json?.version === 2);

  res = await client.call("POST", `/problems/${id}/attempts`, attempt({ outcome: "failed" }));
  check("failed extra practice resets repetitions to 0 and interval to 1", res.json?.repetitions === 0 && res.json?.intervalDays === 1, JSON.stringify({ r: res.json?.repetitions, i: res.json?.intervalDays }));
  check("failed attempt leaves ease unchanged", res.json?.ease === 2.6);
  check("failed attempt has quality 1 or lower", res.json?.attempts?.[0]?.quality <= 1, String(res.json?.attempts?.[0]?.quality));
  check("attempts are listed newest first", new Date(res.json.attempts[0].attemptedAt) >= new Date(res.json.attempts[1].attemptedAt));
  check("version still equals attempt count (3)", res.json?.version === 3 && res.json?.attempts?.length === 3);

  res = await client.call("PATCH", `/problems/${id}`, { difficulty: "hard" });
  check("changing difficulty keeps past attempt quality", res.json?.attempts?.[2]?.quality === 5);

  // Concurrency: two attempts computed from the same state. At most one may lose, and the
  // invariant version === attempts.length must hold whatever the interleaving was.
  res = await client.call("POST", "/problems", baseProblem("race"));
  const raceId = res.json.id;
  const results = await Promise.all([1, 2, 3].map(() => client.call("POST", `/problems/${raceId}/attempts`, attempt())));
  const statuses = results.map((r) => r.status);
  check("concurrent attempts return only 201 or 409", statuses.every((s) => s === 201 || s === 409), statuses.join(","));
  check("at least one concurrent attempt succeeds", statuses.includes(201));
  check("losers carry the retry message", results.filter((r) => r.status === 409).every((r) => r.json?.error?.message === "Problem changed, retry"));
  res = await client.call("GET", `/problems/${raceId}`);
  const wins = statuses.filter((s) => s === 201).length;
  check("stored attempts equal the successful requests", res.json?.attempts?.length === wins, `${res.json?.attempts?.length} vs ${wins}`);
  check("version equals attempt count after the race", res.json?.version === res.json?.attempts?.length);

  res = await client.call("POST", "/problems", baseProblem("first", { firstAttempt: { outcome: "solved_alone", timeMinutes: 5, confidence: 5 } }));
  check("create with firstAttempt is 201 with a schedule", res.status === 201 && res.json?.version === 1 && res.json?.attempts?.length === 1 && typeof res.json?.nextReviewAt === "string" && res.json?.repetitions === 1);

  res = await client.call("POST", "/problems", baseProblem("slow"));
  const slow = await client.call("POST", `/problems/${res.json.id}/attempts`, attempt({ timeMinutes: 16, confidence: 2 }));
  check("slow and low confidence lowers quality to 3", slow.json?.attempts?.[0]?.quality === 3, String(slow.json?.attempts?.[0]?.quality));
}

async function testOwnership(owner, other, problem) {
  console.log("ownership");
  const calls = [
    ["GET", `/problems/${problem.id}`],
    ["PATCH", `/problems/${problem.id}`, { title: "hijack" }],
    ["POST", `/problems/${problem.id}/attempts`, attempt()],
    ["DELETE", `/problems/${problem.id}`],
  ];
  for (const [method, path, body] of calls) {
    const res = await other.call(method, path, body);
    check(`other user ${method} ${path.split("/").length > 3 ? "attempt" : "problem"} is 404, not 403`, res.status === 404, String(res.status));
  }
  let res = await other.call("GET", "/problems");
  check("other user's list does not contain the problem", res.status === 200 && res.json.items.every((item) => item.id !== problem.id));
  res = await other.call("GET", "/stats/summary");
  check("other user's stats start empty", res.json?.totalProblems === 0 && res.json?.totalAttempts === 0);
  res = await owner.call("GET", `/problems/${problem.id}`);
  check("owner's problem is untouched", res.status === 200 && res.json?.title === "Smoke problem renamed");
}

async function testQueueAndStats(client) {
  console.log("queue and stats");
  let res = await client.call("GET", "/queue/today");
  check("queue is 200 with items array", res.status === 200 && Array.isArray(res.json?.items));
  check("queue items are only scheduled problems with daysOverdue", res.json.items.every((item) => item.nextReviewAt !== null && Number.isInteger(item.daysOverdue) && item.daysOverdue >= 0));
  check("queue items have no attempts array", res.json.items.every((item) => !("attempts" in item)));
  res = await client.call("GET", "/queue/today?x=1");
  check("queue rejects query parameters", res.status === 400);

  res = await client.call("GET", "/stats/summary");
  const s = res.json;
  check("summary is 200", res.status === 200);
  check("summary has all fields", ["totalProblems", "totalAttempts", "dueToday", "overdue", "currentStreak", "longestStreak", "attemptsLast7Days", "solvedAloneRate"].every((key) => key in (s ?? {})));
  check("summary counts problems and attempts", s?.totalProblems >= 5 && s?.totalAttempts >= 6);
  check("last 7 days has 7 dated entries ending today", s?.attemptsLast7Days?.length === 7 && s.attemptsLast7Days.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date)));
  check("last 7 days is oldest to newest", s?.attemptsLast7Days?.every((d, i, arr) => i === 0 || arr[i - 1].date < d.date));
  check("today's attempts are counted in the last entry", s?.attemptsLast7Days?.[6]?.count >= 6);
  check("streak is at least 1 after attempts today", s?.currentStreak >= 1 && s?.longestStreak >= s?.currentStreak);
  check("solvedAloneRate is a fraction from 0 to 1", typeof s?.solvedAloneRate === "number" && s.solvedAloneRate >= 0 && s.solvedAloneRate <= 1);

  res = await client.call("GET", "/stats/topics");
  const arrays = res.json?.items?.find((t) => t.topic === "arrays");
  check("topics is 200 with items", res.status === 200 && Array.isArray(res.json?.items));
  check("topic row has the documented fields", !!arrays && ["problems", "attemptedProblems", "attempts", "solvedAloneRate", "avgTimeMinutes", "masteryPercent", "enoughData"].every((key) => key in arrays));
  check("topic problems count includes never-attempted problems", arrays?.problems >= arrays?.attemptedProblems);
  check("enoughData is true from 3 attempted problems", arrays?.enoughData === (arrays?.attemptedProblems >= 3));

  const empty = new Client();
  await register(empty, "empty");
  res = await empty.call("GET", "/stats/summary");
  check("brand-new account: zero counts, null rate", res.json?.totalProblems === 0 && res.json?.totalAttempts === 0 && res.json?.solvedAloneRate === null && res.json?.currentStreak === 0);
  res = await empty.call("GET", "/stats/topics");
  check("brand-new account: no topics", res.json?.items?.length === 0);
  res = await empty.call("GET", "/queue/today");
  check("brand-new account: empty queue", res.json?.items?.length === 0);
}

async function main() {
  console.log(`Smoke test against ${BASE}`);
  try {
    await fetch(`${BASE}/api/auth/me`);
  } catch (error) {
    console.error(`Cannot reach ${BASE}. Start MongoDB and "npm run dev" first.`);
    console.error(String(error?.cause?.message ?? error?.message ?? error));
    process.exit(2);
  }

  await testAuth();

  const owner = new Client();
  const other = new Client();
  await register(owner, "owner");
  await register(other, "other");

  const problem = await testProblems(owner);
  await testAttempts(owner);
  await testOwnership(owner, other, problem);
  await testQueueAndStats(owner);

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.log("Failed checks:");
    for (const name of failures) console.log(`  - ${name}`);
    process.exit(1);
  }
  console.log('Done. Delete the throwaway users in Compass with { email: /^smoke-/ }.');
}

main().catch((error) => {
  console.error("Smoke test crashed:", error);
  process.exit(1);
});
