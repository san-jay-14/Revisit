import { expect, it } from "vitest";
import { plainMessage } from "./messages";

// The left column is what the server really sends (Zod 4 wording).
const CASES: [string, string, string][] = [
  ["Too small: expected string to have >=1 characters", "title", "This field is required"],
  ["Too small: expected string to have >=8 characters", "password", "Use at least 8 characters"],
  ["Too big: expected string to have <=200 characters", "title", "Use at most 200 characters"],
  ["Too small: expected number to be >=1", "firstAttempt.timeMinutes", "Enter a number of minutes, at least 1"],
  ["Too big: expected number to be <=600", "timeMinutes", "Enter a number of minutes, at most 600"],
  ["Too small: expected number to be >=1", "confidence", "Enter a number, at least 1"],
  ["Invalid input: expected number, received null", "timeMinutes", "Enter a number of minutes"],
  ["Invalid input: expected number, received NaN", "confidence", "Enter a number"],
  ["Invalid input: expected int, received number", "timeMinutes", "Enter a whole number"],
  ["Too big: expected array to have <=8 items", "topics", "Use at most 8 items"],
  ["Invalid input: expected string, received undefined", "title", "This field is required"],
  ["Invalid input: expected string, received null", "email", "This field is required"],
  ["Invalid input: expected array, received string", "topics", "Check this value and try again"],
  ['Invalid option: expected one of "easy"|"medium"|"hard"', "difficulty", "Choose one of the options"],
  ["Invalid email address", "email", "Enter a valid email address"],
  ["Invalid email", "email", "Enter a valid email address"],
];

it.each(CASES)("rewrites %s (%s)", (message, path, expected) => {
  expect(plainMessage(message, path)).toBe(expected);
});

it.each([
  "Must be a valid http or https URL",
  "Must be at most 72 bytes",
  "Invalid timezone",
  "A problem with this URL already exists",
  "Invalid email or password",
  "Unrecognized field",
])("leaves a message that is already plain alone: %s", (message) => {
  expect(plainMessage(message, "url")).toBe(message);
});
