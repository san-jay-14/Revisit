import { afterEach, expect, it, vi } from "vitest";
import { ApiError, request, setSessionExpiredHandler, toFormErrors } from "./http";

function replyWith(status: number, body?: unknown) {
  const fetchMock = vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  setSessionExpiredHandler(null);
  vi.unstubAllGlobals();
});

it("sends credentials and a JSON body, and parses a JSON response", async () => {
  const fetchMock = replyWith(200, { ok: true });
  const result = await request("POST", "/things", { a: 1 });
  expect(result).toEqual({ ok: true });
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/things",
    expect.objectContaining({
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: '{"a":1}',
    }),
  );
});

it("returns undefined for a 204", async () => {
  replyWith(204);
  expect(await request("POST", "/auth/logout")).toBeUndefined();
});

it("turns the server's error envelope into a typed ApiError", async () => {
  replyWith(400, {
    error: { code: "VALIDATION_ERROR", message: "Invalid input", details: [{ path: "email", message: "Invalid email" }] },
  });
  const error = await request("POST", "/auth/register", {}).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({
    status: 400,
    code: "VALIDATION_ERROR",
    message: "Invalid input",
    details: [{ path: "email", message: "Invalid email" }],
  });
});

it("uses a generic error when the body is not the envelope", async () => {
  replyWith(502);
  const error = await request("GET", "/things").catch((e: unknown) => e);
  expect(error).toMatchObject({ status: 502, code: "INTERNAL_ERROR", details: [] });
});

it("turns a network failure into an ApiError with code NETWORK_ERROR", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
  const error = await request("GET", "/things").catch((e: unknown) => e);
  expect(error).toMatchObject({ status: 0, code: "NETWORK_ERROR" });
});

it("calls the session-expired handler on a 401 from a non-auth path only", async () => {
  const handler = vi.fn();
  setSessionExpiredHandler(handler);

  replyWith(401);
  await request("GET", "/auth/me").catch(() => undefined);
  await request("POST", "/auth/login", {}).catch(() => undefined);
  expect(handler).not.toHaveBeenCalled();

  await request("GET", "/problems").catch(() => undefined);
  expect(handler).toHaveBeenCalledTimes(1);
});

it("does not call the session-expired handler for other errors", async () => {
  const handler = vi.fn();
  setSessionExpiredHandler(handler);
  replyWith(404);
  await request("GET", "/problems/x").catch(() => undefined);
  expect(handler).not.toHaveBeenCalled();
});

it("toFormErrors keeps only messages for the form's fields, else a form-level message", () => {
  const withFields = new ApiError(400, "VALIDATION_ERROR", "Invalid input", [
    { path: "email", message: "Invalid email" },
    { path: "email", message: "second message ignored" },
    { path: "other", message: "not a field" },
  ]);
  expect(toFormErrors(withFields, ["email", "password"])).toEqual({
    fields: { email: "Enter a valid email address" },
    form: null,
  });

  const noFields = new ApiError(401, "UNAUTHENTICATED", "Invalid email or password");
  expect(toFormErrors(noFields, ["email", "password"])).toEqual({ fields: {}, form: "Invalid email or password" });

  expect(toFormErrors(new Error("boom"), ["email"])).toEqual({ fields: {}, form: "Something went wrong" });
});
