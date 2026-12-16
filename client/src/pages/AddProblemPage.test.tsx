import { fireEvent, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { mockApi, renderAt, resetAfterEach, sentBody, type, USER, type Reply } from "../testUtils";

resetAfterEach();

const ME = { "GET /api/auth/me": { status: 200, body: USER } };

const CREATED: Reply = {
  status: 201,
  body: {
    id: "new1",
    title: "Two Sum",
    platform: "other",
    difficulty: "easy",
    topics: ["arrays", "dp"],
    ease: 2.5,
    intervalDays: 0,
    repetitions: 0,
    nextReviewAt: null,
    lastReviewedAt: null,
    version: 0,
    attempts: [],
  },
};

function fieldOf(element: HTMLElement): string | undefined {
  return element.closest(".field")?.querySelector("input, select, textarea")?.id;
}

async function openForm() {
  renderAt("/problems/new");
  await screen.findByRole("heading", { name: "Add problem" });
}

it("labels every field of the form", async () => {
  mockApi(ME);
  await openForm();
  for (const label of ["Title", "URL (optional)", "Platform", "Difficulty", "Topics (comma separated, up to 8)", "Notes (optional)"]) {
    expect(screen.getByLabelText(label)).toBeTruthy();
  }
});

it("sends the problem without a first attempt unless the checkbox is on, then opens the new problem", async () => {
  const fetchMock = mockApi({ ...ME, "POST /api/problems": CREATED, "GET /api/problems/new1": CREATED });
  await openForm();
  type("Title", "Two Sum");
  type("Topics (comma separated, up to 8)", "arrays, dp, ");
  fireEvent.click(screen.getByRole("button", { name: "Add problem" }));

  expect(await screen.findByRole("heading", { name: "Two Sum" })).toBeTruthy();
  expect(sentBody(fetchMock, "POST /api/problems")).toEqual({
    title: "Two Sum",
    platform: "other",
    difficulty: "easy",
    topics: ["arrays", "dp"],
  });
});

it("sends the first attempt when it is switched on", async () => {
  const fetchMock = mockApi({ ...ME, "POST /api/problems": CREATED, "GET /api/problems/new1": CREATED });
  await openForm();
  expect(screen.queryByLabelText("Time (minutes)")).toBeNull();
  type("Title", "Two Sum");
  fireEvent.click(screen.getByLabelText("Log a first attempt now"));
  type("Time (minutes)", "12");
  fireEvent.change(screen.getByLabelText("Outcome"), { target: { value: "solved_with_hints" } });
  fireEvent.click(screen.getByRole("button", { name: "Add problem" }));

  await screen.findByRole("heading", { name: "Two Sum" });
  expect(sentBody(fetchMock, "POST /api/problems").firstAttempt).toEqual({
    outcome: "solved_with_hints",
    timeMinutes: 12,
    confidence: 3,
  });
});

it("shows server errors under their fields, including nested ones", async () => {
  mockApi({
    ...ME,
    "POST /api/problems": {
      status: 400,
      body: {
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid input",
          details: [
            { path: "title", message: "Too small: expected string to have >=1 characters" },
            { path: "topics.1", message: "Too big: expected string to have <=30 characters" },
            { path: "firstAttempt.timeMinutes", message: "Too small: expected number to be >=1" },
          ],
        },
      },
    },
  });
  await openForm();
  fireEvent.click(screen.getByLabelText("Log a first attempt now"));
  fireEvent.click(screen.getByRole("button", { name: "Add problem" }));

  expect(fieldOf(await screen.findByText("This field is required"))).toBe("title");
  expect(fieldOf(screen.getByText("Use at most 30 characters"))).toBe("topics");
  expect(fieldOf(screen.getByText("Enter a number of minutes, at least 1"))).toBe("firstAttempt.timeMinutes");
  expect(screen.queryByText("Invalid input")).toBeNull();
});

it("shows a duplicate URL (409) as a clear message under the URL field and keeps what was typed", async () => {
  mockApi({
    ...ME,
    "POST /api/problems": {
      status: 409,
      body: { error: { code: "CONFLICT", message: "A problem with this URL already exists" } },
    },
  });
  await openForm();
  type("Title", "Two Sum");
  type("URL (optional)", "https://leetcode.com/problems/two-sum");
  fireEvent.click(screen.getByRole("button", { name: "Add problem" }));

  const message = await screen.findByText("A problem with this URL already exists");
  expect(fieldOf(message)).toBe("url");
  expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Two Sum");
});
