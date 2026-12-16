import { fireEvent, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { EMPTY_DASHBOARD, mockApi, PENDING, renderAt, resetAfterEach, USER, type Reply } from "../testUtils";

resetAfterEach();

const ME = { "GET /api/auth/me": { status: 200, body: USER } };
const SERVER_ERROR: Reply = { status: 500, body: { error: { code: "INTERNAL_ERROR", message: "Server error" } } };

function queueItem(id: string, title: string, daysOverdue: number) {
  return { id, title, difficulty: "medium", topics: ["arrays", "dp"], nextReviewAt: null, daysOverdue };
}

function topic(name: string, mastery: number | null, enoughData: boolean) {
  return {
    topic: name,
    problems: 5,
    attemptedProblems: enoughData ? 4 : 1,
    attempts: 6,
    solvedAloneRate: 0.5,
    avgTimeMinutes: 10,
    masteryPercent: mastery,
    enoughData,
  };
}

function section(title: string): HTMLElement {
  return screen.getByRole("heading", { name: title }).closest("section")!;
}

it("lists the queue with a link to each problem and how overdue it is", async () => {
  mockApi({
    ...ME,
    ...EMPTY_DASHBOARD,
    "GET /api/queue/today": {
      status: 200,
      body: { items: [queueItem("p1", "Two Sum", 2), queueItem("p2", "LRU Cache", 0), queueItem("p3", "Stairs", 1)] },
    },
  });
  renderAt("/");
  const queue = await screen.findByRole("link", { name: "Two Sum" });
  expect(queue.getAttribute("href")).toBe("/problems/p1");
  const inQueue = within(section("Today's queue"));
  expect(inQueue.getByText("2 days overdue")).toBeTruthy();
  expect(inQueue.getByText("1 day overdue")).toBeTruthy();
  expect(inQueue.getByText("due today")).toBeTruthy();
  expect(inQueue.getAllByText("arrays, dp")).toHaveLength(3);
});

it("shows the summary numbers and the 7 days as bars scaled to the busiest day", async () => {
  const days = ["10", "11", "12", "13", "14", "15", "16"].map((day, index) => ({
    date: `2026-12-${day}`,
    count: [1, 0, 2, 4, 0, 1, 2][index],
  }));
  mockApi({
    ...ME,
    ...EMPTY_DASHBOARD,
    "GET /api/stats/summary": {
      status: 200,
      body: {
        totalProblems: 6,
        totalAttempts: 10,
        dueToday: 3,
        overdue: 1,
        currentStreak: 2,
        longestStreak: 4,
        attemptsLast7Days: days,
        solvedAloneRate: 0.25,
      },
    },
  });
  renderAt("/");
  await screen.findByText("Solved alone");
  const summary = within(section("Summary"));
  for (const [label, value] of [
    ["Problems", "6"],
    ["Attempts", "10"],
    ["Due today", "3"],
    ["Overdue", "1"],
    ["Current streak", "2"],
    ["Longest streak", "4"],
    ["Solved alone", "25%"],
  ]) {
    expect(summary.getByText(label).nextElementSibling?.textContent).toBe(value);
  }

  const heightOf = (label: string) =>
    (summary.getByLabelText(label).querySelector(".bar") as HTMLElement).style.height;
  expect(heightOf("2026-12-13: 4 attempts")).toBe("100%");
  expect(heightOf("2026-12-12: 2 attempts")).toBe("50%");
  expect(heightOf("2026-12-11: 0 attempts")).toBe("0%");
  expect(summary.getAllByRole("listitem").map((li) => li.getAttribute("aria-label")?.slice(0, 10))).toEqual(
    days.map((day) => day.date),
  );
});

it("shows a dash for the solved-alone rate when it is null", async () => {
  mockApi({
    ...ME,
    ...EMPTY_DASHBOARD,
    "GET /api/stats/summary": {
      status: 200,
      body: {
        totalProblems: 1,
        totalAttempts: 0,
        dueToday: 0,
        overdue: 0,
        currentStreak: 0,
        longestStreak: 0,
        attemptsLast7Days: [{ date: "2026-12-16", count: 0 }],
        solvedAloneRate: null,
      },
    },
  });
  renderAt("/");
  expect(await screen.findByText("Solved alone")).toBeTruthy();
  expect(screen.getByText("Solved alone").nextElementSibling?.textContent).toBe("–");
});

it("shows only topics with enough data, in the server's order, at most five", async () => {
  mockApi({
    ...ME,
    ...EMPTY_DASHBOARD,
    "GET /api/stats/topics": {
      status: 200,
      body: {
        items: [
          topic("graphs", 0, true),
          topic("tiny", 0, false),
          topic("dp", 10, true),
          topic("trees", 20, true),
          topic("arrays", 30, true),
          topic("strings", 40, true),
          topic("math", 50, true),
        ],
      },
    },
  });
  renderAt("/");
  await screen.findByText("graphs");
  const shown = within(section("Weakest topics"))
    .getAllByRole("listitem")
    .map((li) => li.querySelector("strong")?.textContent);
  expect(shown).toEqual(["graphs", "dp", "trees", "arrays", "strings"]);
  expect(screen.getByText("10% mastered")).toBeTruthy();
});

it("shows an empty message in each section", async () => {
  mockApi({ ...ME, ...EMPTY_DASHBOARD });
  renderAt("/");
  expect(await screen.findByText("Nothing to revisit today.")).toBeTruthy();
  expect(screen.getByText("No problems yet. Add one to start tracking.")).toBeTruthy();
  expect(screen.getByText(/Not enough data yet/)).toBeTruthy();
});

it("shows the weak-topics empty message when no topic has enough data", async () => {
  mockApi({
    ...ME,
    ...EMPTY_DASHBOARD,
    "GET /api/stats/topics": { status: 200, body: { items: [topic("tiny", 0, false)] } },
  });
  renderAt("/");
  expect(await screen.findByText(/Not enough data yet/)).toBeTruthy();
});

it("shows loading in every section while the requests are pending", async () => {
  mockApi({
    ...ME,
    "GET /api/queue/today": PENDING,
    "GET /api/stats/summary": PENDING,
    "GET /api/stats/topics": PENDING,
  });
  renderAt("/");
  await screen.findByRole("heading", { name: "Dashboard" });
  expect(screen.getAllByText("Loading…")).toHaveLength(3);
});

it("shows an error with Retry in a failing section only, and Retry reloads it", async () => {
  const fetchMock = mockApi({
    ...ME,
    ...EMPTY_DASHBOARD,
    "GET /api/queue/today": [SERVER_ERROR, { status: 200, body: { items: [queueItem("p1", "Two Sum", 0)] } }],
  });
  renderAt("/");

  const queue = within(await screen.findByRole("heading", { name: "Today's queue" }).then((h) => h.closest("section")!));
  expect(await queue.findByText("Server error")).toBeTruthy();
  expect(await screen.findByText("No problems yet. Add one to start tracking.")).toBeTruthy();
  expect(screen.getAllByRole("button", { name: "Retry" })).toHaveLength(1);

  fireEvent.click(queue.getByRole("button", { name: "Retry" }));
  expect(await screen.findByRole("link", { name: "Two Sum" })).toBeTruthy();
  const queueCalls = fetchMock.mock.calls.filter(([url]) => url === "/api/queue/today");
  expect(queueCalls).toHaveLength(2);
});
