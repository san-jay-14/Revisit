import { request } from "./http";
import type { LoginInput, RegisterInput, User } from "./types";

export function fetchMe(): Promise<User> {
  return request<User>("GET", "/auth/me");
}

export function login(input: LoginInput): Promise<User> {
  return request<User>("POST", "/auth/login", input);
}

/** Sends the browser's detected IANA timezone along with the credentials. */
export function register(input: LoginInput): Promise<User> {
  const body: RegisterInput = { ...input, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone };
  return request<User>("POST", "/auth/register", body);
}

export function logout(): Promise<void> {
  return request<void>("POST", "/auth/logout");
}
