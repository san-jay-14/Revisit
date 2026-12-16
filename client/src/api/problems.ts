import { request } from "./http";
import type { AttemptInput, ProblemDetail, ProblemFilters, ProblemInput, ProblemPage } from "./types";

export const PAGE_SIZE = 20;

/** Only the filters that are set go into the query string. */
export function listQuery(filters: ProblemFilters): string {
  const params = new URLSearchParams({ page: String(filters.page), pageSize: String(PAGE_SIZE) });
  for (const key of ["topic", "difficulty", "platform", "q"] as const) {
    if (filters[key] !== "") params.set(key, filters[key]);
  }
  return params.toString();
}

export function listProblems(filters: ProblemFilters): Promise<ProblemPage> {
  return request<ProblemPage>("GET", `/problems?${listQuery(filters)}`);
}

export function getProblem(id: string): Promise<ProblemDetail> {
  return request<ProblemDetail>("GET", `/problems/${id}`);
}

export function createProblem(input: ProblemInput): Promise<ProblemDetail> {
  return request<ProblemDetail>("POST", "/problems", input);
}

/** The server accepts only title, url, platform, difficulty, topics and notes here. */
export function updateProblem(id: string, patch: Omit<ProblemInput, "firstAttempt">): Promise<ProblemDetail> {
  return request<ProblemDetail>("PATCH", `/problems/${id}`, patch);
}

export function deleteProblem(id: string): Promise<void> {
  return request<void>("DELETE", `/problems/${id}`);
}

export function logAttempt(id: string, input: AttemptInput): Promise<ProblemDetail> {
  return request<ProblemDetail>("POST", `/problems/${id}/attempts`, input);
}
