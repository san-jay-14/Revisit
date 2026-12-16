import { Types } from "mongoose";
import { AppError } from "../errors";
import { Problem } from "../models/Problem";
import type { CreateProblemInput, ListQuery, UpdateProblemInput } from "../schemas/problems";

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);
const DUPLICATE_KEY_CODE = 11000;
const DUPLICATE_URL_MESSAGE = "A problem with this URL already exists";

/** Trims, lowercases and de-duplicates topics, keeping the first occurrence of each. */
export function normalizeTopics(topics: string[]): string[] {
  const normalized = topics.map((topic) => topic.trim().toLowerCase());
  return [...new Set(normalized)];
}

/**
 * Returns the canonical form of an http(s) URL: lowercase host, no fragment,
 * no trailing slash on the path, query kept. Returns null if it is not a valid http(s) URL.
 */
export function normalizeUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!ALLOWED_PROTOCOLS.has(url.protocol)) return null;

  const path = url.pathname.replace(/\/$/, "");
  return `${url.protocol}//${url.host}${path}${url.search}`;
}

interface AttemptRecord {
  attemptedAt: Date;
  outcome: string;
  timeMinutes: number;
  confidence: number;
  note?: string | null;
  quality: number;
}

interface ProblemRecord {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  title: string;
  url?: string | null;
  platform: string;
  difficulty: string;
  topics: string[];
  notes?: string | null;
  ease: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt?: Date | null;
  lastReviewedAt?: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

interface DetailRecord extends ProblemRecord {
  attempts: AttemptRecord[];
}

interface ListRecord extends ProblemRecord {
  attemptCount: number;
  lastAttemptedAt: Date | null;
}

function toPublicFields(problem: ProblemRecord) {
  return {
    id: problem._id.toString(),
    userId: problem.userId.toString(),
    title: problem.title,
    ...(problem.url != null && { url: problem.url }),
    platform: problem.platform,
    difficulty: problem.difficulty,
    topics: problem.topics,
    ...(problem.notes != null && { notes: problem.notes }),
    ease: problem.ease,
    intervalDays: problem.intervalDays,
    repetitions: problem.repetitions,
    nextReviewAt: problem.nextReviewAt ?? null,
    lastReviewedAt: problem.lastReviewedAt ?? null,
    version: problem.version,
    createdAt: problem.createdAt,
    updatedAt: problem.updatedAt,
  };
}

function toPublicAttempt(attempt: AttemptRecord) {
  return {
    attemptedAt: attempt.attemptedAt,
    outcome: attempt.outcome,
    timeMinutes: attempt.timeMinutes,
    confidence: attempt.confidence,
    ...(attempt.note != null && { note: attempt.note }),
    quality: attempt.quality,
  };
}

function toPublicDetail(problem: DetailRecord) {
  const newestFirst = [...problem.attempts].sort((a, b) => b.attemptedAt.getTime() - a.attemptedAt.getTime());
  return { ...toPublicFields(problem), attempts: newestFirst.map(toPublicAttempt) };
}

function toPublicListItem(problem: ListRecord) {
  return {
    ...toPublicFields(problem),
    attemptCount: problem.attemptCount,
    lastAttemptedAt: problem.lastAttemptedAt,
  };
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === DUPLICATE_KEY_CODE;
}

function notFound(): AppError {
  return new AppError("NOT_FOUND", "Problem not found");
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function createProblem(userId: string, input: CreateProblemInput) {
  const { url, ...fields } = input;
  try {
    const problem = await Problem.create({ ...fields, userId, ...(url && { url }) });
    return toPublicDetail(problem.toObject());
  } catch (error) {
    if (isDuplicateKeyError(error)) throw new AppError("CONFLICT", DUPLICATE_URL_MESSAGE);
    throw error;
  }
}

export async function listProblems(userId: string, query: ListQuery) {
  const { page, pageSize, topic, difficulty, platform, q } = query;
  const filter = {
    userId: new Types.ObjectId(userId),
    ...(topic && { topics: topic }),
    ...(difficulty && { difficulty }),
    ...(platform && { platform }),
    ...(q && { title: { $regex: escapeRegex(q), $options: "i" } }),
  };

  const [items, total] = await Promise.all([
    Problem.aggregate<ListRecord>([
      { $match: filter },
      { $sort: { createdAt: -1, _id: -1 } },
      { $skip: (page - 1) * pageSize },
      { $limit: pageSize },
      {
        $addFields: {
          attemptCount: { $size: { $ifNull: ["$attempts", []] } },
          lastAttemptedAt: { $max: "$attempts.attemptedAt" },
        },
      },
      { $project: { attempts: 0, __v: 0 } },
    ]),
    Problem.countDocuments(filter),
  ]);

  return { items: items.map(toPublicListItem), page, pageSize, total };
}

export async function getProblem(userId: string, id: string) {
  const problem = await Problem.findOne({ _id: id, userId }).lean();
  if (!problem) throw notFound();
  return toPublicDetail(problem);
}

export async function updateProblem(userId: string, id: string, patch: UpdateProblemInput) {
  const { url, ...fields } = patch;
  const set = { ...fields, ...(typeof url === "string" && { url }) };
  const update = {
    ...(Object.keys(set).length > 0 && { $set: set }),
    ...(url === null && { $unset: { url: "" } }),
  };

  try {
    const problem = await Problem.findOneAndUpdate({ _id: id, userId }, update, {
      returnDocument: "after",
      runValidators: true,
    }).lean();
    if (!problem) throw notFound();
    return toPublicDetail(problem);
  } catch (error) {
    if (isDuplicateKeyError(error)) throw new AppError("CONFLICT", DUPLICATE_URL_MESSAGE);
    throw error;
  }
}

export async function deleteProblem(userId: string, id: string): Promise<void> {
  const result = await Problem.deleteOne({ _id: id, userId });
  if (result.deletedCount === 0) throw notFound();
}
