import { fireEvent, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { EMPTY_DASHBOARD, mockApi, NOT_LOGGED_IN, renderAt, resetAfterEach, USER } from "./testUtils";

resetAfterEach();

it("keeps the user logged in on refresh: /me succeeds, so the protected page shows", async () => {
  mockApi({ "GET /api/auth/me": { status: 200, body: USER }, ...EMPTY_DASHBOARD });
  renderAt("/");
  expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeTruthy();
  expect(screen.getByText("me@example.com")).toBeTruthy();
});

it("sends a logged-out visitor from a protected page to the login page", async () => {
  mockApi({ "GET /api/auth/me": NOT_LOGGED_IN });
  renderAt("/");
  expect(await screen.findByRole("heading", { name: "Log in" })).toBeTruthy();
});

it("sends a logged-in user away from the login page", async () => {
  mockApi({ "GET /api/auth/me": { status: 200, body: USER }, ...EMPTY_DASHBOARD });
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

it("logs out and returns to the login page", async () => {
  const fetchMock = mockApi({
    "GET /api/auth/me": { status: 200, body: USER },
    ...EMPTY_DASHBOARD,
    "POST /api/auth/logout": { status: 204 },
  });
  renderAt("/");
  fireEvent.click(await screen.findByRole("button", { name: "Log out" }));
  expect(await screen.findByRole("heading", { name: "Log in" })).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", expect.objectContaining({ method: "POST" }));
});
