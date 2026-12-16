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

/** Empty but valid replies for the three dashboard endpoints. */
export const EMPTY_DASHBOARD: Record<string, Reply> = {
  "GET /api/queue/today": { status: 200, body: { items: [] } },
  "GET /api/stats/summary": {
    status: 200,
    body: {
      totalProblems: 0,
      totalAttempts: 0,
      dueToday: 0,
      overdue: 0,
      currentStreak: 0,
      longestStreak: 0,
      attemptsLast7Days: [],
      solvedAloneRate: null,
    },
  },
  "GET /api/stats/topics": { status: 200, body: { items: [] } },
};

/** Cleans the DOM and restores fetch after every test in the file that calls this. */
export function resetAfterEach(): void {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
}

// jsdom does not implement showModal() and close() on <dialog>: open and close it by the `open` attribute.
if (typeof HTMLDialogElement.prototype.showModal !== "function") {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
}

/** A reply that never arrives, to keep a request in its loading state. */
export const PENDING: Reply = { status: -1 };

/**
 * Replaces fetch with replies keyed by "METHOD /api/path". Any other request fails the test.
 * A list of replies is used in order, and the last one repeats.
 */
export function mockApi(replies: Record<string, Reply | Reply[]>) {
  const used: Record<string, number> = {};
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${url}`;
    const entry = replies[key];
    if (!entry) throw new Error(`Unexpected request: ${key}`);
    const sequence = Array.isArray(entry) ? entry : [entry];
    const reply = sequence[Math.min(used[key] ?? 0, sequence.length - 1)];
    used[key] = (used[key] ?? 0) + 1;
    if (reply.status === PENDING.status) return new Promise<Response>(() => undefined);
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
