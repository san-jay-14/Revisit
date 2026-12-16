import { fireEvent, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { mockApi, PENDING, renderAt, resetAfterEach, type, USER, type Reply } from "../testUtils";

resetAfterEach();

const ME = { "GET /api/auth/me": { status: 200, body: USER } };
const SERVER_ERROR: Reply = { status: 500, body: { error: { code: "INTERNAL_ERROR", message: "Server error" } } };

function item(id: string, title: string) {
  return {
    id,
    title,
    platform: "leetcode",
    difficulty: "hard",
    topics: ["arrays"],
    attemptCount: 2,
    lastAttemptedAt: null,
    // 18:30 UTC is midnight of the 18th in Asia/Kolkata.
    nextReviewAt: "2026-12-17T18:30:00Z",
  };
}

function list(items: unknown[], total: number, page = 1): Reply {
  return { status: 200, body: { items, page, pageSize: 20, total } };
}

const BASE = "/api/problems?page=1&pageSize=20";

function requested(fetchMock: ReturnType<typeof mockApi>): string[] {
  return fetchMock.mock.calls.map(([url]) => url as string).filter((url) => url.startsWith("/api/problems"));
}

it("loads the list described by the URL query and shows each row with its date in the user's timezone", async () => {
  const fetchMock = mockApi({
    ...ME,
    [`GET ${BASE.replace("page=1", "page=2")}&topic=arrays&difficulty=hard&q=sum`]: list([item("p1", "Two Sum")], 21, 2),
  });
  renderAt("/problems?topic=arrays&difficulty=hard&page=2&q=sum");

  const link = await screen.findByRole("link", { name: "Two Sum" });
  expect(link.getAttribute("href")).toBe("/problems/p1");
  expect(screen.getByText("Next review: 18 Dec 2026")).toBeTruthy();
  expect(screen.getByText("2 attempts")).toBeTruthy();
  expect(requested(fetchMock)).toEqual(["/api/problems?page=2&pageSize=20&topic=arrays&difficulty=hard&q=sum"]);
  expect((screen.getByLabelText("Search title") as HTMLInputElement).value).toBe("sum");
  expect((screen.getByLabelText("Difficulty") as HTMLSelectElement).value).toBe("hard");
});

it("goes back to page 1 when a filter changes", async () => {
  const fetchMock = mockApi({
    ...ME,
    [`GET ${BASE.replace("page=1", "page=2")}`]: list([item("p1", "Two Sum")], 45, 2),
    [`GET ${BASE}&platform=codeforces`]: list([item("p2", "Other")], 1),
  });
  renderAt("/problems?page=2");
  await screen.findByRole("link", { name: "Two Sum" });

  fireEvent.change(screen.getByLabelText("Platform"), { target: { value: "codeforces" } });
  expect(await screen.findByRole("link", { name: "Other" })).toBeTruthy();
  expect(requested(fetchMock).at(-1)).toBe(`${BASE}&platform=codeforces`);
});

it("applies title search and topic on submit, lowercasing the topic", async () => {
  const fetchMock = mockApi({
    ...ME,
    [`GET ${BASE}`]: list([item("p1", "Two Sum")], 1),
    [`GET ${BASE}&topic=hash%20map&q=two`.replace("%20", "+")]: list([item("p3", "Two Pointers")], 1),
  });
  renderAt("/problems");
  await screen.findByRole("link", { name: "Two Sum" });

  type("Search title", "  two ");
  type("Topic", "Hash Map");
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  expect(await screen.findByRole("link", { name: "Two Pointers" })).toBeTruthy();
  expect(requested(fetchMock).at(-1)).toBe(`${BASE}&topic=hash+map&q=two`);
});

it("pages through the results and disables the ends", async () => {
  const fetchMock = mockApi({
    ...ME,
    [`GET ${BASE}`]: list([item("p1", "First page")], 45),
    [`GET ${BASE.replace("page=1", "page=2")}`]: list([item("p2", "Second page")], 45, 2),
  });
  renderAt("/problems");
  await screen.findByRole("link", { name: "First page" });
  expect(screen.getByText("Page 1 of 3")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(await screen.findByRole("link", { name: "Second page" })).toBeTruthy();
  expect(screen.getByText("Page 2 of 3")).toBeTruthy();
  expect(requested(fetchMock).at(-1)).toBe(BASE.replace("page=1", "page=2"));
});

it("clears all filters", async () => {
  const fetchMock = mockApi({
    ...ME,
    [`GET ${BASE}&difficulty=easy`]: list([item("p1", "Filtered")], 1),
    [`GET ${BASE}`]: list([item("p2", "Everything")], 1),
  });
  renderAt("/problems?difficulty=easy");
  await screen.findByRole("link", { name: "Filtered" });
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(await screen.findByRole("link", { name: "Everything" })).toBeTruthy();
  expect(requested(fetchMock).at(-1)).toBe(BASE);
});

it("shows loading while the request is pending", async () => {
  mockApi({ ...ME, [`GET ${BASE}`]: PENDING });
  renderAt("/problems");
  expect(await screen.findByText("Loading…")).toBeTruthy();
});

it("shows an empty message, a different one when filters are set", async () => {
  mockApi({
    ...ME,
    [`GET ${BASE}`]: list([], 0),
    [`GET ${BASE}&q=zzz`]: list([], 0),
  });
  renderAt("/problems");
  expect(await screen.findByText("No problems yet. Add one to start tracking.")).toBeTruthy();

  type("Search title", "zzz");
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  expect(await screen.findByText("No problems match these filters.")).toBeTruthy();
});

it("shows an error with Retry, and Retry loads the list again", async () => {
  const fetchMock = mockApi({ ...ME, [`GET ${BASE}`]: [SERVER_ERROR, list([item("p1", "Two Sum")], 1)] });
  renderAt("/problems");
  expect(await screen.findByText("Server error")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByRole("link", { name: "Two Sum" })).toBeTruthy();
  expect(requested(fetchMock)).toHaveLength(2);
});
