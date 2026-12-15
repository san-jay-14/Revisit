import { describe, expect, it } from "vitest";
import { loadConfig } from "../config/env";

const validEnv = {
  MONGODB_URI: "mongodb://127.0.0.1:27017/revisit",
  JWT_SECRET: "change-me",
};

describe("loadConfig", () => {
  it("applies the defaults for PORT and NODE_ENV", () => {
    const config = loadConfig(validEnv);
    expect(config.PORT).toBe(5000);
    expect(config.NODE_ENV).toBe("development");
  });

  it("names MONGODB_URI when it is missing", () => {
    expect(() => loadConfig({ JWT_SECRET: "change-me" })).toThrow(/MONGODB_URI/);
  });

  it("names JWT_SECRET when it is missing", () => {
    expect(() => loadConfig({ MONGODB_URI: validEnv.MONGODB_URI })).toThrow(/JWT_SECRET/);
  });

  it("rejects the placeholder secret in production", () => {
    expect(() => loadConfig({ ...validEnv, NODE_ENV: "production" })).toThrow(/JWT_SECRET/);
  });

  it("rejects a secret shorter than 16 characters in production", () => {
    expect(() =>
      loadConfig({ ...validEnv, NODE_ENV: "production", JWT_SECRET: "a".repeat(15) }),
    ).toThrow(/JWT_SECRET/);
  });

  it("accepts a 16 character secret in production", () => {
    const config = loadConfig({ ...validEnv, NODE_ENV: "production", JWT_SECRET: "a".repeat(16) });
    expect(config.NODE_ENV).toBe("production");
  });
});
