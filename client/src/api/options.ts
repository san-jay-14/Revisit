import type { Difficulty, Outcome, Platform } from "./types";

export interface Option<T extends string> {
  value: T;
  label: string;
}

export const DIFFICULTY_OPTIONS: Option<Difficulty>[] = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
];

export const PLATFORM_OPTIONS: Option<Platform>[] = [
  { value: "leetcode", label: "LeetCode" },
  { value: "codeforces", label: "Codeforces" },
  { value: "hackerrank", label: "HackerRank" },
  { value: "geeksforgeeks", label: "GeeksforGeeks" },
  { value: "codechef", label: "CodeChef" },
  { value: "other", label: "Other" },
];

export const OUTCOME_OPTIONS: Option<Outcome>[] = [
  { value: "solved_alone", label: "Solved alone" },
  { value: "solved_with_hints", label: "Solved with hints" },
  { value: "failed", label: "Failed" },
];

export function labelFor<T extends string>(options: Option<T>[], value: T): string {
  return options.find((option) => option.value === value)?.label ?? value;
}
