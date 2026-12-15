import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError } from "../errors";
import { errorHandler, notFoundHandler } from "../middleware/errorHandler";

function buildApp() {
  const app = express();
  app.get("/boom", () => {
    throw new Error("mongo password is hunter2 at /srv/app/db.ts:42");
  });
  app.get("/conflict", () => {
    throw new AppError("CONFLICT", "Already exists");
  });
  app.get("/invalid", () => {
    throw new AppError("VALIDATION_ERROR", "Invalid input", [{ path: "email", message: "Invalid email" }]);
  });
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

describe("errorHandler", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns a generic 500 without leaking the real error", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(buildApp()).get("/boom");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: "INTERNAL_ERROR", message: "Something went wrong" } });
    expect(res.text).not.toContain("hunter2");
    expect(res.text).not.toContain("db.ts");
    expect(logged).toHaveBeenCalledOnce();
  });

  it("sends an AppError with its code and status", async () => {
    const res = await request(buildApp()).get("/conflict");

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: { code: "CONFLICT", message: "Already exists" } });
  });

  it("includes details when the AppError has them", async () => {
    const res = await request(buildApp()).get("/invalid");

    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ path: "email", message: "Invalid email" }]);
  });

  it("returns 404 NOT_FOUND for an unknown route", async () => {
    const res = await request(buildApp()).get("/nope");

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});
