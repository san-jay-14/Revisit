import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { request } from "../api/http";
import { AuthProvider, useAuth } from "./useAuth";
import { mockApi, resetAfterEach, USER } from "../testUtils";

resetAfterEach();

function Probe() {
  const { user, status } = useAuth();
  return (
    <>
      <p>{status === "ready" ? (user ? `user:${user.email}` : "logged-out") : status}</p>
      <button type="button" onClick={() => void request("GET", "/problems").catch(() => undefined)}>
        load
      </button>
    </>
  );
}

it("drops the user when another call is answered 401 mid-session", async () => {
  mockApi({
    "GET /api/auth/me": { status: 200, body: USER },
    "GET /api/problems": { status: 401, body: { error: { code: "UNAUTHENTICATED", message: "Not authenticated" } } },
  });
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  expect(await screen.findByText("user:me@example.com")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "load" }));
  expect(await screen.findByText("logged-out")).toBeTruthy();
});

it("keeps the user when another call fails with a non-401 error", async () => {
  mockApi({
    "GET /api/auth/me": { status: 200, body: USER },
    "GET /api/problems": { status: 500, body: { error: { code: "INTERNAL_ERROR", message: "Server error" } } },
  });
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  await screen.findByText("user:me@example.com");
  fireEvent.click(screen.getByRole("button", { name: "load" }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.getByText("user:me@example.com")).toBeTruthy();
});
