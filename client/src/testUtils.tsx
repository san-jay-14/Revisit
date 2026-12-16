import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, vi } from "vitest";
import { App } from "./App";

export interface Reply {
  status: number;
  body?: unknown;
}

export const USER = { id: "u1", email: "me@example.com", timezone: "Asia/Kolkata" };
export const NOT_LOGGED_IN: Reply = {
  status: 401,
  body: { error: { code: "UNAUTHENTICATED", message: "Not authenticated" } },
};

/** Cleans the DOM and restores fetch after every test in the file that calls this. */
export function resetAfterEach(): void {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
}

/** Replaces fetch with replies keyed by "METHOD /api/path". Any other request fails the test. */
export function mockApi(replies: Record<string, Reply>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${url}`;
    const reply = replies[key];
    if (!reply) throw new Error(`Unexpected request: ${key}`);
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

export function type(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

/** The parsed JSON body of the first request with this "METHOD /api/path" key. */
export function sentBody(fetchMock: ReturnType<typeof mockApi>, key: string): Record<string, unknown> {
  const call = fetchMock.mock.calls.find(([url, init]) => `${init?.method ?? "GET"} ${url}` === key);
  return JSON.parse(call![1]!.body as string);
}
