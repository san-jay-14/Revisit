import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";

interface Reply {
  status: number;
  body?: unknown;
}

const USER = { id: "u1", email: "me@example.com", timezone: "Asia/Kolkata" };
const NOT_LOGGED_IN: Reply = {
  status: 401,
  body: { error: { code: "UNAUTHENTICATED", message: "Not authenticated" } },
};

let fetchMock: ReturnType<typeof vi.fn>;

/** Replaces fetch with replies keyed by "METHOD /api/path". Anything else is a failing test. */
function mockApi(replies: Record<string, Reply | (() => Reply)>) {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${url}`;
    const reply = replies[key];
    if (!reply) throw new Error(`Unexpected request: ${key}`);
    const { status, body } = typeof reply === "function" ? reply() : reply;
    return new Response(body === undefined ? null : JSON.stringify(body), { status });
  });
  vi.stubGlobal("fetch", fetchMock);
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function sentBody(key: string): Record<string, unknown> {
  const call = fetchMock.mock.calls.find(([url, init]) => `${init?.method ?? "GET"} ${url}` === key);
  return JSON.parse(call![1].body as string);
}

beforeEach(() => {
  vi.stubGlobal("fetch", undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps the user logged in on refresh: /me succeeds, so the protected page shows", async () => {
  mockApi({ "GET /api/auth/me": { status: 200, body: USER } });
  renderAt("/");
  expect(await screen.findByRole("heading", { name: "Revisit" })).toBeTruthy();
  expect(screen.getByText("me@example.com")).toBeTruthy();
});

it("sends a logged-out visitor from a protected page to the login page", async () => {
  mockApi({ "GET /api/auth/me": NOT_LOGGED_IN });
  renderAt("/");
  expect(await screen.findByRole("heading", { name: "Log in" })).toBeTruthy();
});

it("sends a logged-in user away from the login page", async () => {
  mockApi({ "GET /api/auth/me": { status: 200, body: USER } });
  renderAt("/login");
  expect(await screen.findByText("me@example.com")).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Log in" })).toBeNull();
});

it("shows a retry screen when the server cannot be reached", async () => {
  mockApi({ "GET /api/auth/me": { status: 500, body: { error: { code: "INTERNAL_ERROR", message: "Server error" } } } });
  renderAt("/login");
  expect(await screen.findByText("Could not reach the server.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
});

it("shows server validation messages under the matching fields on register", async () => {
  mockApi({
    "GET /api/auth/me": NOT_LOGGED_IN,
    "POST /api/auth/register": {
      status: 400,
      body: {
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid input",
          details: [
            { path: "email", message: "Invalid email" },
            { path: "password", message: "Too small: expected at least 8 characters" },
          ],
        },
      },
    },
  });
  renderAt("/register");
  await screen.findByRole("heading", { name: "Register" });
  type("Email", "nope");
  type("Password", "short");
  fireEvent.click(screen.getByRole("button", { name: "Register" }));

  const emailError = await screen.findByText("Invalid email");
  expect(emailError.closest(".field")?.querySelector("input")?.id).toBe("email");
  const passwordError = screen.getByText("Too small: expected at least 8 characters");
  expect(passwordError.closest(".field")?.querySelector("input")?.id).toBe("password");
  expect(screen.queryByText("Invalid input")).toBeNull();
});

it("sends the browser timezone when registering, then shows the protected page", async () => {
  mockApi({
    "GET /api/auth/me": NOT_LOGGED_IN,
    "POST /api/auth/register": { status: 201, body: USER },
  });
  renderAt("/register");
  await screen.findByRole("heading", { name: "Register" });
  type("Email", "me@example.com");
  type("Password", "Passw0rd!x");
  fireEvent.click(screen.getByRole("button", { name: "Register" }));

  expect(await screen.findByText("me@example.com")).toBeTruthy();
  expect(sentBody("POST /api/auth/register")).toEqual({
    email: "me@example.com",
    password: "Passw0rd!x",
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
});

it("shows a wrong-credentials message on the form when login fails", async () => {
  mockApi({
    "GET /api/auth/me": NOT_LOGGED_IN,
    "POST /api/auth/login": {
      status: 401,
      body: { error: { code: "UNAUTHENTICATED", message: "Invalid email or password" } },
    },
  });
  renderAt("/login");
  await screen.findByRole("heading", { name: "Log in" });
  type("Email", "me@example.com");
  type("Password", "wrong-password");
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));
  expect(await screen.findByText("Invalid email or password")).toBeTruthy();
});

it("logs out and returns to the login page", async () => {
  mockApi({
    "GET /api/auth/me": { status: 200, body: USER },
    "POST /api/auth/logout": { status: 204 },
  });
  renderAt("/");
  fireEvent.click(await screen.findByRole("button", { name: "Log out" }));
  expect(await screen.findByRole("heading", { name: "Log in" })).toBeTruthy();
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", expect.objectContaining({ method: "POST" })));
});
