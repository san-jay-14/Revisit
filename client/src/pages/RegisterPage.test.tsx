import { fireEvent, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { EMPTY_DASHBOARD, mockApi, NOT_LOGGED_IN, renderAt, resetAfterEach, sentBody, type, USER } from "../testUtils";

resetAfterEach();

it("shows server validation messages under the matching fields", async () => {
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
            { path: "password", message: "Too small: expected string to have >=8 characters" },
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

  const emailError = await screen.findByText("Enter a valid email address");
  expect(emailError.closest(".field")?.querySelector("input")?.id).toBe("email");
  const passwordError = screen.getByText("Use at least 8 characters");
  expect(passwordError.closest(".field")?.querySelector("input")?.id).toBe("password");
  expect(screen.queryByText("Invalid input")).toBeNull();
});

it("shows a duplicate-email conflict as a form message", async () => {
  mockApi({
    "GET /api/auth/me": NOT_LOGGED_IN,
    "POST /api/auth/register": {
      status: 409,
      body: { error: { code: "CONFLICT", message: "Email already registered" } },
    },
  });
  renderAt("/register");
  await screen.findByRole("heading", { name: "Register" });
  type("Email", "me@example.com");
  type("Password", "Passw0rd!x");
  fireEvent.click(screen.getByRole("button", { name: "Register" }));
  expect(await screen.findByText("Email already registered")).toBeTruthy();
});

it("sends the browser timezone when registering, then shows the protected page", async () => {
  const fetchMock = mockApi({
    "GET /api/auth/me": NOT_LOGGED_IN,
    "POST /api/auth/register": { status: 201, body: USER },
    ...EMPTY_DASHBOARD,
  });
  renderAt("/register");
  await screen.findByRole("heading", { name: "Register" });
  type("Email", "me@example.com");
  type("Password", "Passw0rd!x");
  fireEvent.click(screen.getByRole("button", { name: "Register" }));

  expect(await screen.findByText("me@example.com")).toBeTruthy();
  expect(sentBody(fetchMock, "POST /api/auth/register")).toEqual({
    email: "me@example.com",
    password: "Passw0rd!x",
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
});
