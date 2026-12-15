import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { User } from "../models/User";
import { clearCollections, startTestDatabase, stopTestDatabase, testConfig } from "./helpers";

const app = createApp(testConfig);
const productionApp = createApp({
  ...testConfig,
  NODE_ENV: "production",
  JWT_SECRET: "production-secret-that-is-long-enough",
});

const credentials = { email: "ada@example.com", password: "correct-horse" };
const SEVEN_DAYS_SECONDS = 7 * 24 * 60 * 60;

function register(body: unknown = credentials, target = app) {
  return request(target).post("/api/auth/register").send(body as object);
}

function login(body: unknown = credentials) {
  return request(app).post("/api/auth/login").send(body as object);
}

function setCookieHeaders(res: request.Response): string[] {
  return (res.headers["set-cookie"] as unknown as string[] | undefined) ?? [];
}

function authCookie(res: request.Response): string {
  const cookie = setCookieHeaders(res).find((header) => header.startsWith("token="));
  if (!cookie) throw new Error("No token cookie in response");
  return cookie;
}

function tokenFrom(res: request.Response): string {
  return authCookie(res).split(";")[0].slice("token=".length);
}

function withToken(token: string): [string, string] {
  return ["Cookie", `token=${token}`];
}

beforeAll(startTestDatabase);
afterAll(stopTestDatabase);
beforeEach(clearCollections);

describe("POST /api/auth/register", () => {
  it("creates the user and returns id, email and timezone", async () => {
    const res = await register();

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      email: "ada@example.com",
      timezone: "Asia/Kolkata",
    });
  });

  it("sets an httpOnly, SameSite=Lax cookie that lasts 7 days and is not Secure outside production", async () => {
    const cookie = authCookie(await register());

    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain(`Max-Age=${SEVEN_DAYS_SECONDS}`);
    expect(cookie).not.toContain("Secure");
  });

  it("marks the cookie Secure in production", async () => {
    const res = await register(credentials, productionApp);

    expect(res.status).toBe(201);
    expect(authCookie(res)).toContain("Secure");
  });

  it("signs a JWT whose payload is the user id and which expires in 7 days", async () => {
    const res = await register();

    const payload = jwt.verify(tokenFrom(res), testConfig.JWT_SECRET) as jwt.JwtPayload;
    expect(payload.sub).toBe(res.body.id);
    expect(payload.exp! - payload.iat!).toBe(SEVEN_DAYS_SECONDS);
  });

  it("trims and lowercases the email", async () => {
    const res = await register({ ...credentials, email: "  Ada@Example.COM " });

    expect(res.status).toBe(201);
    expect(res.body.email).toBe("ada@example.com");
  });

  it("stores a supplied timezone", async () => {
    const res = await register({ ...credentials, timezone: "America/New_York" });

    expect(res.body.timezone).toBe("America/New_York");
  });

  it("stores a bcrypt hash with cost 12, never the password", async () => {
    await register();

    const stored = await User.findOne({ email: credentials.email });
    expect(stored?.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(stored?.passwordHash).not.toContain(credentials.password);
  });

  it("rejects a duplicate email with 409 CONFLICT", async () => {
    await register();
    const res = await register();

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
  });

  it("treats the same email in a different case as a duplicate", async () => {
    await register();
    const res = await register({ ...credentials, email: " ADA@example.com" });

    expect(res.status).toBe(409);
  });

  it.each([
    ["an invalid email", { ...credentials, email: "not-an-email" }, "email"],
    ["an email over 254 characters", { ...credentials, email: `${"a".repeat(250)}@x.com` }, "email"],
    ["an invalid timezone", { ...credentials, timezone: "Mars/Phobos" }, "timezone"],
    ["a password of 7 characters", { ...credentials, password: "a".repeat(7) }, "password"],
    ["a password of 73 characters", { ...credentials, password: "a".repeat(73) }, "password"],
    ["a password over 72 bytes", { ...credentials, password: "é".repeat(40) }, "password"],
    ["a non-string password", { ...credentials, password: 12345678 }, "password"],
    ["a missing email", { password: credentials.password }, "email"],
  ])("rejects %s with 400 VALIDATION_ERROR", async (_name, body, path) => {
    const res = await register(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ path })]));
  });

  it.each([
    ["8 characters", "a".repeat(8)],
    ["72 characters", "a".repeat(72)],
    ["72 bytes of multi-byte characters", "é".repeat(36)],
  ])("accepts a password of %s", async (_name, password) => {
    const res = await register({ ...credentials, password });

    expect(res.status).toBe(201);
  });

  it("returns the error envelope with code, message and details for a validation error", async () => {
    const res = await register({});

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid input",
        details: expect.arrayContaining([
          { path: "email", message: expect.any(String) },
          { path: "password", message: expect.any(String) },
        ]),
      },
    });
  });

  it("rejects a request with no body", async () => {
    const res = await request(app).post("/api/auth/register");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("POST /api/auth/login", () => {
  beforeEach(async () => {
    await register();
  });

  it("returns the user and sets the cookie", async () => {
    const res = await login();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: expect.any(String),
      email: "ada@example.com",
      timezone: "Asia/Kolkata",
    });
    expect(authCookie(res)).toContain("HttpOnly");
  });

  it("is case insensitive on the email", async () => {
    const res = await login({ ...credentials, email: " ADA@Example.com " });

    expect(res.status).toBe(200);
  });

  it("returns the same 401 for a wrong password and an unknown email", async () => {
    const wrongPassword = await login({ ...credentials, password: "wrong-password" });
    const unknownEmail = await login({ email: "nobody@example.com", password: credentials.password });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error.code).toBe("UNAUTHENTICATED");
    expect(unknownEmail.body).toEqual(wrongPassword.body);
    expect(setCookieHeaders(wrongPassword)).toEqual([]);
  });

  it("rejects a body missing the password with 400", async () => {
    const res = await login({ email: credentials.email });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("GET /api/auth/me", () => {
  it("returns the current user for a valid cookie", async () => {
    const registered = await register();

    const res = await request(app)
      .get("/api/auth/me")
      .set(...withToken(tokenFrom(registered)));

    expect(res.status).toBe(200);
    expect(res.body).toEqual(registered.body);
  });

  it("returns 401 without a cookie", async () => {
    const res = await request(app).get("/api/auth/me");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("returns 401 for a garbage token", async () => {
    const res = await request(app)
      .get("/api/auth/me")
      .set(...withToken("not-a-jwt"));

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("returns 401 for a token signed with another secret", async () => {
    const registered = await register();
    const forged = jwt.sign({ sub: registered.body.id }, "some-other-secret-entirely");

    const res = await request(app).get("/api/auth/me").set(...withToken(forged));

    expect(res.status).toBe(401);
  });

  it("returns 401 for an expired token", async () => {
    const registered = await register();
    const expired = jwt.sign({ sub: registered.body.id }, testConfig.JWT_SECRET, { expiresIn: -10 });

    const res = await request(app).get("/api/auth/me").set(...withToken(expired));

    expect(res.status).toBe(401);
  });

  it("returns 401 when the user no longer exists", async () => {
    const registered = await register();
    await User.deleteMany({});

    const res = await request(app)
      .get("/api/auth/me")
      .set(...withToken(tokenFrom(registered)));

    expect(res.status).toBe(401);
  });
});

describe("POST /api/auth/logout", () => {
  it("clears the cookie and returns 204", async () => {
    const registered = await register();

    const res = await request(app)
      .post("/api/auth/logout")
      .set(...withToken(tokenFrom(registered)));

    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    const cleared = authCookie(res);
    expect(cleared).toMatch(/^token=;/);
    expect(cleared).toContain("HttpOnly");
    expect(cleared).toContain("SameSite=Lax");
    expect(new Date(/Expires=([^;]+)/.exec(cleared)![1]).getTime()).toBeLessThan(Date.now());
  });

  it("returns 401 without a cookie and does not touch the cookie", async () => {
    const res = await request(app).post("/api/auth/logout");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
    expect(setCookieHeaders(res)).toEqual([]);
  });
});

describe("responses never expose internals", () => {
  it("contains no passwordHash, _id or __v in register, login or me", async () => {
    const registered = await register();
    const loggedIn = await login();
    const me = await request(app)
      .get("/api/auth/me")
      .set(...withToken(tokenFrom(registered)));
    const stored = await User.findOne({ email: credentials.email });

    for (const res of [registered, loggedIn, me]) {
      const text = JSON.stringify(res.body);
      expect(text).not.toContain("passwordHash");
      expect(text).not.toContain("_id");
      expect(text).not.toContain("__v");
      expect(text).not.toContain(stored!.passwordHash);
    }
  });

  it("contains no passwordHash in a conflict or validation error", async () => {
    await register();
    const conflict = await register();
    const invalid = await register({});

    expect(JSON.stringify(conflict.body)).not.toContain("passwordHash");
    expect(JSON.stringify(invalid.body)).not.toContain("passwordHash");
  });
});

describe("app-level error handling", () => {
  it("returns 400 VALIDATION_ERROR 'Malformed JSON' for a broken JSON body", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .set("Content-Type", "application/json")
      .send('{"email": "ada@example.com", ');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: "VALIDATION_ERROR", message: "Malformed JSON" } });
  });

  it.each(["/api/nope", "/api/auth/nope", "/"])("returns 404 NOT_FOUND for the unknown route %s", async (path) => {
    const res = await request(app).get(path);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});
