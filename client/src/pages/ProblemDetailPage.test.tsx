import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { mockApi, renderAt, resetAfterEach, sentBody, type, USER, type Reply } from "../testUtils";

resetAfterEach();

const ME = { "GET /api/auth/me": { status: 200, body: USER } };

function problem(overrides: Record<string, unknown> = {}): Reply {
  return {
    status: 200,
    body: {
      id: "p1",
      title: "Two Sum",
      url: "https://leetcode.com/problems/two-sum",
      platform: "leetcode",
      difficulty: "easy",
      topics: ["arrays", "hash map"],
      notes: "use a map",
      ease: 2.5,
      intervalDays: 1,
      repetitions: 1,
      // 18:30 UTC is midnight of the next day in Asia/Kolkata.
      nextReviewAt: "2026-12-16T18:30:00Z",
      lastReviewedAt: "2026-12-15T10:00:00Z",
      version: 2,
      attempts: [
        { attemptedAt: "2026-12-15T10:00:00Z", outcome: "solved_alone", timeMinutes: 8, confidence: 5, quality: 5 },
        { attemptedAt: "2026-12-12T10:00:00Z", outcome: "failed", timeMinutes: 20, confidence: 2, note: "forgot the map", quality: 1 },
      ],
      ...overrides,
    },
  };
}

function dialog(): HTMLDialogElement {
  return document.querySelector("dialog")!;
}

async function openAttemptDialog() {
  fireEvent.click(await screen.findByRole("button", { name: "Log attempt" }));
}

function fillAttempt(minutes: string) {
  type("Time (minutes)", minutes);
  fireEvent.change(screen.getByLabelText("Outcome"), { target: { value: "solved_with_hints" } });
  fireEvent.change(screen.getByLabelText("Confidence (1 to 5)"), { target: { value: "4" } });
}

const CONFLICT: Reply = {
  status: 409,
  body: { error: { code: "CONFLICT", message: "Problem changed, retry" } },
};

it("shows the fields, the schedule and the attempts in the order the server sends them (newest first)", async () => {
  mockApi({ ...ME, "GET /api/problems/p1": problem() });
  renderAt("/problems/p1");

  expect(await screen.findByRole("heading", { name: "Two Sum" })).toBeTruthy();
  expect(screen.getByText("arrays, hash map")).toBeTruthy();
  expect(screen.getByText("Next review").nextElementSibling?.textContent).toBe("17 Dec 2026");
  const dates = within(screen.getByRole("list")).getAllByRole("listitem").map((li) => li.querySelector("strong")?.textContent);
  expect(dates).toEqual(["15 Dec 2026", "12 Dec 2026"]);
  expect(screen.getByText("forgot the map")).toBeTruthy();
});

it("shows a message when there are no attempts yet", async () => {
  mockApi({ ...ME, "GET /api/problems/p1": problem({ attempts: [], nextReviewAt: null }) });
  renderAt("/problems/p1");
  expect(await screen.findByText("No attempts yet.")).toBeTruthy();
});

it("shows a not-found state for an unknown problem", async () => {
  mockApi({
    ...ME,
    "GET /api/problems/p1": { status: 404, body: { error: { code: "NOT_FOUND", message: "Problem not found" } } },
  });
  renderAt("/problems/p1");
  expect(await screen.findByText("Problem not found.")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Back to problems" })).toBeTruthy();
});

it("shows an error with Retry when loading fails", async () => {
  mockApi({
    ...ME,
    "GET /api/problems/p1": [
      { status: 500, body: { error: { code: "INTERNAL_ERROR", message: "Server error" } } },
      problem(),
    ],
  });
  renderAt("/problems/p1");
  expect(await screen.findByText("Server error")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByRole("heading", { name: "Two Sum" })).toBeTruthy();
});

it("edits the problem in place and shows the saved values", async () => {
  const fetchMock = mockApi({
    ...ME,
    "GET /api/problems/p1": [problem(), problem({ title: "Two Sum II" })],
    "PATCH /api/problems/p1": problem({ title: "Two Sum II" }),
  });
  renderAt("/problems/p1");
  fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
  expect((screen.getByLabelText("Topics (comma separated, up to 8)") as HTMLInputElement).value).toBe("arrays, hash map");
  type("Title", "Two Sum II");
  type("Notes (optional)", "");
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

  expect(await screen.findByRole("heading", { name: "Two Sum II" })).toBeTruthy();
  expect(sentBody(fetchMock, "PATCH /api/problems/p1")).toEqual({
    title: "Two Sum II",
    url: "https://leetcode.com/problems/two-sum",
    platform: "leetcode",
    difficulty: "easy",
    topics: ["arrays", "hash map"],
    notes: "",
  });
});

it("shows a duplicate URL (409) under the URL field while editing", async () => {
  mockApi({
    ...ME,
    "GET /api/problems/p1": problem(),
    "PATCH /api/problems/p1": {
      status: 409,
      body: { error: { code: "CONFLICT", message: "A problem with this URL already exists" } },
    },
  });
  renderAt("/problems/p1");
  fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  const message = await screen.findByText("A problem with this URL already exists");
  expect(message.closest(".field")?.querySelector("input")?.id).toBe("url");
});

it("deletes only after the user confirms, then returns to the list", async () => {
  const fetchMock = mockApi({
    ...ME,
    "GET /api/problems/p1": problem(),
    "DELETE /api/problems/p1": { status: 204 },
    "GET /api/problems?page=1&pageSize=20": { status: 200, body: { items: [], page: 1, pageSize: 20, total: 0 } },
  });
  renderAt("/problems/p1");
  const deleteButton = await screen.findByRole("button", { name: "Delete" });

  const confirmDialog = () => within(screen.getByRole("dialog", { name: "Delete this problem?" }));
  fireEvent.click(deleteButton);
  fireEvent.click(confirmDialog().getByRole("button", { name: "Cancel" }));
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);

  fireEvent.click(deleteButton);
  fireEvent.click(confirmDialog().getByRole("button", { name: "Delete" }));
  expect(await screen.findByRole("heading", { name: "Problems" })).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith("/api/problems/p1", expect.objectContaining({ method: "DELETE" }));
});

it("logs an attempt in a native dialog, closes it, and shows the updated next review date", async () => {
  const fetchMock = mockApi({
    ...ME,
    "GET /api/problems/p1": [problem(), problem({ nextReviewAt: "2026-12-20T18:30:00Z" })],
    "POST /api/problems/p1/attempts": problem({ nextReviewAt: "2026-12-20T18:30:00Z" }),
  });
  renderAt("/problems/p1");
  await screen.findByRole("heading", { name: "Two Sum" });
  expect(dialog().hasAttribute("open")).toBe(false);

  await openAttemptDialog();
  expect(dialog().hasAttribute("open")).toBe(true);
  fillAttempt("12");
  fireEvent.click(within(dialog()).getByRole("button", { name: "Log attempt" }));

  await waitFor(() => expect(screen.getByText("Next review").nextElementSibling?.textContent).toBe("21 Dec 2026"));
  expect(dialog().hasAttribute("open")).toBe(false);
  expect(sentBody(fetchMock, "POST /api/problems/p1/attempts")).toEqual({
    outcome: "solved_with_hints",
    timeMinutes: 12,
    confidence: 4,
  });
});

it("on a 409 keeps the dialog open with the typed values and says to try again; a second submit works", async () => {
  const fetchMock = mockApi({
    ...ME,
    "GET /api/problems/p1": problem(),
    "POST /api/problems/p1/attempts": [CONFLICT, problem()],
  });
  renderAt("/problems/p1");
  await openAttemptDialog();
  fillAttempt("12");
  fireEvent.click(within(dialog()).getByRole("button", { name: "Log attempt" }));

  expect(await within(dialog()).findByText("Problem changed, try again")).toBeTruthy();
  expect(dialog().hasAttribute("open")).toBe(true);
  expect((screen.getByLabelText("Time (minutes)") as HTMLInputElement).value).toBe("12");
  expect((screen.getByLabelText("Outcome") as HTMLSelectElement).value).toBe("solved_with_hints");
  // The data behind the dialog was refreshed.
  await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => url === "/api/problems/p1")).toHaveLength(2));

  fireEvent.click(within(dialog()).getByRole("button", { name: "Log attempt" }));
  await waitFor(() => expect(dialog().hasAttribute("open")).toBe(false));
});

it("shows server validation errors under the dialog fields", async () => {
  mockApi({
    ...ME,
    "GET /api/problems/p1": problem(),
    "POST /api/problems/p1/attempts": {
      status: 400,
      body: {
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid input",
          details: [{ path: "timeMinutes", message: "Too small: expected number to be >=1" }],
        },
      },
    },
  });
  renderAt("/problems/p1");
  await openAttemptDialog();
  fireEvent.click(within(dialog()).getByRole("button", { name: "Log attempt" }));
  const message = await screen.findByText("Enter a number of minutes, at least 1");
  expect(message.closest(".field")?.querySelector("input")?.id).toBe("timeMinutes");
  expect(dialog().hasAttribute("open")).toBe(true);
});

it("closes the dialog with Cancel", async () => {
  mockApi({ ...ME, "GET /api/problems/p1": problem() });
  renderAt("/problems/p1");
  await openAttemptDialog();
  fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(dialog().hasAttribute("open")).toBe(false));
});
