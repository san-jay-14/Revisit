import { fireEvent, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { EMPTY_DASHBOARD, mockApi, NOT_LOGGED_IN, renderAt, resetAfterEach, sentBody, type, USER } from "../testUtils";

resetAfterEach();

async function openLogin() {
  await screen.findByRole("heading", { name: "Log in" });
}

it("shows a wrong-credentials message on the form when login fails", async () => {
  mockApi({
    "GET /api/auth/me": NOT_LOGGED_IN,
    "POST /api/auth/login": {
      status: 401,
      body: { error: { code: "UNAUTHENTICATED", message: "Invalid email or password" } },
    },
  });
  renderAt("/login");
  await openLogin();
  type("Email", "me@example.com");
  type("Password", "wrong-password");
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));
  expect(await screen.findByText("Invalid email or password")).toBeTruthy();
});

it("shows server validation messages under the matching fields", async () => {
  mockApi({
    "GET /api/auth/me": NOT_LOGGED_IN,
    "POST /api/auth/login": {
      status: 400,
      body: {
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid input",
          details: [
            { path: "email", message: "Too small: expected string to have >=1 characters" },
            { path: "password", message: "Too small: expected string to have >=1 characters" },
          ],
        },
      },
    },
  });
  renderAt("/login");
  await openLogin();
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));

  const errors = await screen.findAllByRole("alert");
  expect(errors).toHaveLength(2);
  expect(errors[0].closest(".field")?.querySelector("input")?.id).toBe("email");
  expect(errors[1].closest(".field")?.querySelector("input")?.id).toBe("password");
});

it("logs in and shows the protected page", async () => {
  const fetchMock = mockApi({
    "GET /api/auth/me": NOT_LOGGED_IN,
    "POST /api/auth/login": { status: 200, body: USER },
    ...EMPTY_DASHBOARD,
  });
  renderAt("/login");
  await openLogin();
  type("Email", "me@example.com");
  type("Password", "Passw0rd!x");
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));

  expect(await screen.findByText("me@example.com")).toBeTruthy();
  expect(sentBody(fetchMock, "POST /api/auth/login")).toEqual({ email: "me@example.com", password: "Passw0rd!x" });
});
