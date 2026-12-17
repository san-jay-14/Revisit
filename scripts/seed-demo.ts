// Seeds a demo account with backdated attempts, using the real scheduler.
// Run from the server folder so the server's dependencies resolve:
//   cd server
//   MONGODB_URI=mongodb://127.0.0.1:27017/revisit_demo npx tsx ../scripts/seed-demo.ts
// It only touches the one demo account (email below) and its problems.
import { createRequire } from "node:module";
import { Problem } from "../server/src/models/Problem";
import { User } from "../server/src/models/User";
import { nextSchedule, type ScheduleState } from "../server/src/services/scheduler";

const require = createRequire(`${process.cwd()}/package.json`);
const mongoose = require("mongoose") as typeof import("mongoose");
const bcrypt = require("bcrypt") as typeof import("bcrypt");
const { DateTime } = require("luxon") as typeof import("luxon");

const URI = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/revisit_demo";
const DEMO_EMAIL = "demo@revisit.app";
const DEMO_PASSWORD = "revisit-demo-1";
const ZONE = "Asia/Kolkata";

type Difficulty = "easy" | "medium" | "hard";
type Outcome = "solved_alone" | "solved_with_hints" | "failed";
type Platform = "leetcode" | "codeforces" | "hackerrank" | "geeksforgeeks" | "codechef" | "other";

// [title, leetcode slug, difficulty, topics, platform]
const PROBLEMS: [string, string, Difficulty, string[], Platform][] = [
  ["Two Sum", "two-sum", "easy", ["arrays", "hash map"], "leetcode"],
  ["Valid Parentheses", "valid-parentheses", "easy", ["stack", "strings"], "leetcode"],
  ["Merge Two Sorted Lists", "merge-two-sorted-lists", "easy", ["linked list"], "leetcode"],
  ["Best Time to Buy and Sell Stock", "best-time-to-buy-and-sell-stock", "easy", ["arrays", "greedy"], "leetcode"],
  ["Valid Palindrome", "valid-palindrome", "easy", ["strings", "two pointers"], "leetcode"],
  ["Binary Search", "binary-search", "easy", ["binary search", "arrays"], "leetcode"],
  ["Reverse Linked List", "reverse-linked-list", "easy", ["linked list"], "leetcode"],
  ["Contains Duplicate", "contains-duplicate", "easy", ["arrays", "hash map"], "leetcode"],
  ["Climbing Stairs", "climbing-stairs", "easy", ["dp"], "leetcode"],
  ["Maximum Depth of Binary Tree", "maximum-depth-of-binary-tree", "easy", ["trees", "dfs"], "leetcode"],
  ["Invert Binary Tree", "invert-binary-tree", "easy", ["trees", "dfs"], "leetcode"],
  ["Group Anagrams", "group-anagrams", "medium", ["strings", "hash map"], "leetcode"],
  ["Top K Frequent Elements", "top-k-frequent-elements", "medium", ["heap", "hash map"], "leetcode"],
  ["3Sum", "3sum", "medium", ["arrays", "two pointers"], "leetcode"],
  ["Longest Substring Without Repeating Characters", "longest-substring-without-repeating-characters", "medium", ["strings", "sliding window"], "leetcode"],
  ["Container With Most Water", "container-with-most-water", "medium", ["arrays", "two pointers"], "leetcode"],
  ["Product of Array Except Self", "product-of-array-except-self", "medium", ["arrays"], "leetcode"],
  ["Binary Tree Level Order Traversal", "binary-tree-level-order-traversal", "medium", ["trees", "bfs"], "leetcode"],
  ["Number of Islands", "number-of-islands", "medium", ["graphs", "dfs", "bfs"], "leetcode"],
  ["Course Schedule", "course-schedule", "medium", ["graphs", "topological sort"], "leetcode"],
  ["Coin Change", "coin-change", "medium", ["dp"], "leetcode"],
  ["House Robber", "house-robber", "medium", ["dp"], "leetcode"],
  ["Longest Increasing Subsequence", "longest-increasing-subsequence", "medium", ["dp", "binary search"], "leetcode"],
  ["Word Break", "word-break", "medium", ["dp", "strings"], "leetcode"],
  ["Unique Paths", "unique-paths", "medium", ["dp"], "leetcode"],
  ["Rotting Oranges", "rotting-oranges", "medium", ["graphs", "bfs"], "leetcode"],
  ["Validate Binary Search Tree", "validate-binary-search-tree", "medium", ["trees", "dfs"], "leetcode"],
  ["Kth Smallest Element in a BST", "kth-smallest-element-in-a-bst", "medium", ["trees", "dfs"], "leetcode"],
  ["Search in Rotated Sorted Array", "search-in-rotated-sorted-array", "medium", ["binary search", "arrays"], "leetcode"],
  ["Merge Intervals", "merge-intervals", "medium", ["arrays", "sorting"], "leetcode"],
  ["LRU Cache", "lru-cache", "medium", ["hash map", "linked list", "design"], "leetcode"],
  ["Trapping Rain Water", "trapping-rain-water", "hard", ["arrays", "two pointers", "stack"], "leetcode"],
  ["Merge k Sorted Lists", "merge-k-sorted-lists", "hard", ["linked list", "heap"], "leetcode"],
  ["Median of Two Sorted Arrays", "median-of-two-sorted-arrays", "hard", ["binary search", "arrays"], "leetcode"],
  ["Word Ladder", "word-ladder", "hard", ["graphs", "bfs", "strings"], "leetcode"],
  ["Edit Distance", "edit-distance", "hard", ["dp", "strings"], "leetcode"],
  ["Minimum Window Substring", "minimum-window-substring", "hard", ["strings", "sliding window"], "leetcode"],
  ["Serialize and Deserialize Binary Tree", "serialize-and-deserialize-binary-tree", "hard", ["trees", "design"], "leetcode"],
  ["Watermelon", "", "easy", ["math"], "codeforces"],
  ["Way Too Long Words", "", "easy", ["strings"], "codeforces"],
  ["Kadane's Algorithm", "", "medium", ["arrays", "dp"], "geeksforgeeks"],
  ["Left View of Binary Tree", "", "medium", ["trees", "bfs"], "geeksforgeeks"],
];

// Topics the demo user is weaker at, so the dashboard has something to say.
const WEAK_TOPICS = new Set(["dp", "graphs", "heap"]);
const STRONG_TOPICS = new Set(["arrays", "hash map", "strings", "linked list"]);
const NEVER_ATTEMPTED = new Set(["Serialize and Deserialize Binary Tree", "Left View of Binary Tree", "Edit Distance"]);

// A small seeded random generator, so the same demo comes out every time.
let seed = 20261217;
function random(): number {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}
function between(min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

function pickOutcome(topics: string[], difficulty: Difficulty): Outcome {
  let skill = difficulty === "easy" ? 0.8 : difficulty === "medium" ? 0.55 : 0.3;
  if (topics.some((t) => WEAK_TOPICS.has(t))) skill -= 0.2;
  else if (topics.some((t) => STRONG_TOPICS.has(t))) skill += 0.15;
  const roll = random();
  if (roll < skill) return "solved_alone";
  if (roll < skill + (1 - skill) * 0.6) return "solved_with_hints";
  return "failed";
}

function attemptNumbers(outcome: Outcome, difficulty: Difficulty) {
  const target = { easy: 15, medium: 30, hard: 60 }[difficulty];
  const slow = random() < 0.3;
  const base = Math.round(target * (outcome === "solved_alone" ? 0.55 : outcome === "solved_with_hints" ? 0.9 : 1.2));
  return {
    timeMinutes: Math.max(4, slow ? base + between(5, 15) : base + between(-3, 6)),
    confidence: outcome === "solved_alone" ? between(3, 5) : outcome === "solved_with_hints" ? between(2, 4) : between(1, 2),
  };
}

const NOTES: Record<Outcome, string[]> = {
  solved_alone: ["", "", "Clean on the first try", "Remembered the pattern", "Faster than last time"],
  solved_with_hints: ["Needed a hint on the edge case", "Forgot the base case", "Got the idea after sketching an example", "Off by one at first"],
  failed: ["Could not see the recurrence", "Ran out of time", "Missed the visited set", "Brute force only"],
};

async function main(): Promise<void> {
  await mongoose.connect(URI);

  const existing = await User.findOne({ email: DEMO_EMAIL });
  if (existing) {
    await Problem.deleteMany({ userId: existing._id });
    await User.deleteOne({ _id: existing._id });
  }
  const user = await User.create({
    email: DEMO_EMAIL,
    passwordHash: await bcrypt.hash(DEMO_PASSWORD, 12),
    timezone: ZONE,
  });

  const now = DateTime.now().setZone(ZONE);
  const today = now.startOf("day");
  let attemptsTotal = 0;

  for (const [title, slug, difficulty, topics, platform] of PROBLEMS) {
    const never = NEVER_ATTEMPTED.has(title);
    const url = slug ? `https://leetcode.com/problems/${slug}/` : undefined;
    const createdDaysAgo = between(6, 21);

    let state: ScheduleState = { ease: 2.5, intervalDays: 0, repetitions: 0, nextReviewAt: null, lastReviewedAt: null };
    const attempts: Record<string, unknown>[] = [];

    if (!never) {
      let day = today.minus({ days: between(1, Math.min(createdDaysAgo, 16)) });
      while (day <= today) {
        let at = day.set({ hour: between(8, 22), minute: between(0, 59) });
        if (at > now) at = now.minus({ minutes: between(20, 240) });
        const outcome = pickOutcome(topics, difficulty);
        const { timeMinutes, confidence } = attemptNumbers(outcome, difficulty);
        const result = nextSchedule(state, { outcome, timeMinutes, confidence, attemptedAt: at.toJSDate(), difficulty }, ZONE);
        const note = NOTES[outcome][between(0, NOTES[outcome].length - 1)];
        attempts.push({
          attemptedAt: at.toJSDate(),
          outcome,
          timeMinutes,
          confidence,
          ...(note !== "" && { note }),
          quality: result.quality,
        });
        state = {
          ease: result.ease,
          intervalDays: result.intervalDays,
          repetitions: result.repetitions,
          nextReviewAt: result.nextReviewAt,
          lastReviewedAt: result.lastReviewedAt,
        };
        // The next review happens on the due day, sometimes a day or two late.
        const due = DateTime.fromJSDate(state.nextReviewAt!, { zone: ZONE }).startOf("day");
        day = due.plus({ days: random() < 0.35 ? between(1, 2) : 0 });
      }
    }

    const createdAt = (attempts.length > 0
      ? DateTime.fromJSDate(attempts[0].attemptedAt as Date).minus({ days: between(0, 2) })
      : today.minus({ days: createdDaysAgo }).set({ hour: 10 })
    ).toJSDate();

    await Problem.collection.insertOne({
      userId: user._id,
      title,
      ...(url && { url }),
      platform,
      difficulty,
      topics,
      attempts,
      ease: state.ease,
      intervalDays: state.intervalDays,
      repetitions: state.repetitions,
      nextReviewAt: state.nextReviewAt,
      lastReviewedAt: state.lastReviewedAt,
      version: attempts.length,
      createdAt,
      updatedAt: attempts.length > 0 ? (attempts.at(-1)!.attemptedAt as Date) : createdAt,
      __v: 0,
    });
    attemptsTotal += attempts.length;
  }

  console.log(`Seeded ${PROBLEMS.length} problems and ${attemptsTotal} attempts for ${DEMO_EMAIL} in ${URI}`);
  await mongoose.disconnect();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
