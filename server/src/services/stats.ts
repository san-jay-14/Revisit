import { DateTime } from "luxon";
import { Types } from "mongoose";
import { Problem } from "../models/Problem";
import { now } from "./clock";
import { loadUserTimezone, toPublicFields } from "./problems";

const QUEUE_LIMIT = 200;
const RECENT_DAYS = 7;
const ENOUGH_DATA_THRESHOLD = 3;
const DAY_FORMAT = "%Y-%m-%d";

interface DailyCount {
  date: string;
  count: number;
  solvedAlone: number;
}

interface TopicRow {
  _id: string;
  problems: number;
  attemptedProblems: number;
  attempts: number;
  solvedAlone: number;
  timeSum: number;
  mastered: number;
}

/** Today in the user's timezone, as a Luxon value at local midnight. */
function localToday(timezone: string): DateTime {
  return DateTime.fromJSDate(now(), { zone: timezone }).startOf("day");
}

function ownedBy(userId: string) {
  return { userId: new Types.ObjectId(userId) };
}

/** Whole local calendar days between the due date and today, never negative. */
export function daysOverdue(dueAt: Date, today: DateTime): number {
  const dueDay = DateTime.fromJSDate(dueAt, { zone: today.zone }).startOf("day");
  return Math.max(0, Math.round(today.diff(dueDay, "days").days));
}

export async function getQueue(userId: string) {
  const timezone = await loadUserTimezone(userId);
  const today = localToday(timezone);
  const startOfTomorrow = today.plus({ days: 1 }).toJSDate();

  // A date comparison never matches null, so problems with no schedule are excluded.
  const problems = await Problem.find({ ...ownedBy(userId), nextReviewAt: { $lt: startOfTomorrow } })
    .sort({ nextReviewAt: 1, ease: 1, _id: 1 })
    .limit(QUEUE_LIMIT)
    .select("-attempts")
    .lean();

  return {
    items: problems.map((problem) => ({
      ...toPublicFields(problem),
      daysOverdue: daysOverdue(problem.nextReviewAt!, today),
    })),
  };
}

/** One row per local calendar day that has attempts, oldest first. */
export async function dailyAttemptCounts(userId: string, timezone: string): Promise<DailyCount[]> {
  const rows = await Problem.aggregate<{ _id: string; count: number; solvedAlone: number }>([
    { $match: ownedBy(userId) },
    { $project: { attempts: 1 } },
    { $unwind: "$attempts" },
    {
      $group: {
        _id: { $dateToString: { format: DAY_FORMAT, date: "$attempts.attemptedAt", timezone } },
        count: { $sum: 1 },
        solvedAlone: { $sum: { $cond: [{ $eq: ["$attempts.outcome", "solved_alone"] }, 1, 0] } },
      },
    },
    { $sort: { _id: 1 } },
  ]);
  return rows.map((row) => ({ date: row._id, count: row.count, solvedAlone: row.solvedAlone }));
}

/** Consecutive days ending today, or ending yesterday if nothing is logged today yet. */
export function currentStreak(days: Set<string>, today: DateTime): number {
  let cursor = days.has(today.toISODate()!) ? today : today.minus({ days: 1 });
  let streak = 0;
  while (days.has(cursor.toISODate()!)) {
    streak += 1;
    cursor = cursor.minus({ days: 1 });
  }
  return streak;
}

/** The longest run of consecutive calendar days. `sortedDays` is ascending and unique. */
export function longestStreak(sortedDays: string[]): number {
  let longest = 0;
  let run = 0;
  let previous: string | null = null;
  for (const day of sortedDays) {
    const nextAfterPrevious: string | null = previous && DateTime.fromISO(previous).plus({ days: 1 }).toISODate();
    run = nextAfterPrevious === day ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }
  return longest;
}

/** Seven `{ date, count }` entries, oldest to newest, ending today, zero filled. */
export function lastSevenDays(counts: DailyCount[], today: DateTime) {
  const byDate = new Map(counts.map((entry) => [entry.date, entry.count]));
  return Array.from({ length: RECENT_DAYS }, (_, index) => {
    const date = today.minus({ days: RECENT_DAYS - 1 - index }).toISODate()!;
    return { date, count: byDate.get(date) ?? 0 };
  });
}

export async function getSummary(userId: string) {
  const timezone = await loadUserTimezone(userId);
  const today = localToday(timezone);
  const startOfToday = today.toJSDate();
  const startOfTomorrow = today.plus({ days: 1 }).toJSDate();
  const owner = ownedBy(userId);

  const [totalProblems, dueToday, overdue, daily] = await Promise.all([
    Problem.countDocuments(owner),
    Problem.countDocuments({ ...owner, nextReviewAt: { $gte: startOfToday, $lt: startOfTomorrow } }),
    Problem.countDocuments({ ...owner, nextReviewAt: { $lt: startOfToday } }),
    dailyAttemptCounts(userId, timezone),
  ]);

  const totalAttempts = daily.reduce((sum, entry) => sum + entry.count, 0);
  const solvedAlone = daily.reduce((sum, entry) => sum + entry.solvedAlone, 0);
  const days = daily.map((entry) => entry.date);

  return {
    totalProblems,
    totalAttempts,
    dueToday,
    overdue,
    currentStreak: currentStreak(new Set(days), today),
    longestStreak: longestStreak(days),
    attemptsLast7Days: lastSevenDays(daily, today),
    solvedAloneRate: totalAttempts === 0 ? null : solvedAlone / totalAttempts,
  };
}

/** One row per topic. A problem with several topics is counted in each of them. */
async function topicRows(userId: string): Promise<TopicRow[]> {
  return Problem.aggregate<TopicRow>([
    { $match: ownedBy(userId) },
    { $project: { topics: 1, attempts: 1 } },
    {
      $addFields: {
        attemptCount: { $size: { $ifNull: ["$attempts", []] } },
        solvedCount: {
          $size: { $filter: { input: { $ifNull: ["$attempts", []] }, cond: { $eq: ["$$this.outcome", "solved_alone"] } } },
        },
        timeSum: { $sum: "$attempts.timeMinutes" },
        latestSolved: {
          $let: {
            vars: {
              latest: {
                $arrayElemAt: [
                  {
                    $filter: {
                      input: { $ifNull: ["$attempts", []] },
                      cond: { $eq: ["$$this.attemptedAt", { $max: "$attempts.attemptedAt" }] },
                    },
                  },
                  -1,
                ],
              },
            },
            in: { $cond: [{ $eq: ["$$latest.outcome", "solved_alone"] }, 1, 0] },
          },
        },
      },
    },
    { $unwind: "$topics" },
    {
      $group: {
        _id: "$topics",
        problems: { $sum: 1 },
        attemptedProblems: { $sum: { $cond: [{ $gt: ["$attemptCount", 0] }, 1, 0] } },
        attempts: { $sum: "$attemptCount" },
        solvedAlone: { $sum: "$solvedCount" },
        timeSum: { $sum: "$timeSum" },
        mastered: { $sum: "$latestSolved" },
      },
    },
  ]);
}

function toTopicStats(row: TopicRow) {
  return {
    topic: row._id,
    problems: row.problems,
    attemptedProblems: row.attemptedProblems,
    attempts: row.attempts,
    solvedAloneRate: row.attempts === 0 ? null : row.solvedAlone / row.attempts,
    avgTimeMinutes: row.attempts === 0 ? null : Math.round((row.timeSum / row.attempts) * 10) / 10,
    masteryPercent: row.attemptedProblems === 0 ? null : Math.round((row.mastered / row.attemptedProblems) * 100),
    enoughData: row.attemptedProblems >= ENOUGH_DATA_THRESHOLD,
  };
}

type TopicStats = ReturnType<typeof toTopicStats>;

/** Weakest first: mastery ascending (nulls last), then more attempted problems, then name. */
export function compareTopics(a: TopicStats, b: TopicStats): number {
  if (a.masteryPercent !== b.masteryPercent) {
    if (a.masteryPercent === null) return 1;
    if (b.masteryPercent === null) return -1;
    return a.masteryPercent - b.masteryPercent;
  }
  if (a.attemptedProblems !== b.attemptedProblems) return b.attemptedProblems - a.attemptedProblems;
  return a.topic < b.topic ? -1 : a.topic > b.topic ? 1 : 0;
}

export async function getTopicStats(userId: string) {
  const rows = await topicRows(userId);
  return { items: rows.map(toTopicStats).sort(compareTopics) };
}
