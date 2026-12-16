import { z } from "zod";
import {
  DIFFICULTIES,
  MAX_NOTES_LENGTH,
  MAX_TITLE_LENGTH,
  MAX_TOPIC_LENGTH,
  MAX_TOPICS,
  MAX_URL_LENGTH,
  OUTCOMES,
  PLATFORMS,
} from "../models/Problem";
import { normalizeTopics, normalizeUrl } from "../services/problems";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const MAX_ATTEMPT_MINUTES = 600;
const MAX_ATTEMPT_NOTE_LENGTH = 1000;
const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

const title = z.string().trim().min(1).max(MAX_TITLE_LENGTH);
const notes = z.string().max(MAX_NOTES_LENGTH);
const platform = z.enum(PLATFORMS);
const difficulty = z.enum(DIFFICULTIES);

// null means "no url": an empty string clears the url instead of storing "".
const url = z.string().transform((raw, ctx): string | null => {
  if (raw.trim() === "") return null;

  const normalized = normalizeUrl(raw);
  if (normalized === null) {
    ctx.issues.push({ code: "custom", message: "Must be a valid http or https URL", input: raw });
    return z.NEVER;
  }
  if (normalized.length > MAX_URL_LENGTH) {
    ctx.issues.push({ code: "custom", message: `Must be at most ${MAX_URL_LENGTH} characters`, input: raw });
    return z.NEVER;
  }
  return normalized;
});

const topics = z
  .array(z.string())
  .transform(normalizeTopics)
  .pipe(z.array(z.string().min(1).max(MAX_TOPIC_LENGTH)).max(MAX_TOPICS));

// Strict: attemptedAt and quality are set by the server, so sending them is an error.
export const attemptInputSchema = z.strictObject({
  outcome: z.enum(OUTCOMES),
  timeMinutes: z.number().int().min(1).max(MAX_ATTEMPT_MINUTES),
  confidence: z.number().int().min(1).max(5),
  note: z.string().max(MAX_ATTEMPT_NOTE_LENGTH).optional(),
});

export const createProblemSchema = z.strictObject({
  title,
  url: url.optional(),
  platform: platform.optional(),
  difficulty,
  topics: topics.optional(),
  notes: notes.optional(),
  firstAttempt: attemptInputSchema.optional(),
});

export const updateProblemSchema = z
  .strictObject({
    title: title.optional(),
    url: url.optional(),
    platform: platform.optional(),
    difficulty: difficulty.optional(),
    topics: topics.optional(),
    notes: notes.optional(),
  })
  .refine((fields) => Object.keys(fields).length > 0, { message: "At least one field is required" });

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  topic: z.string().trim().toLowerCase().optional(),
  difficulty: difficulty.optional(),
  platform: platform.optional(),
  q: z.string().trim().max(MAX_TITLE_LENGTH).optional(),
});

export const problemIdSchema = z.object({
  id: z.string().regex(OBJECT_ID_PATTERN, "Invalid id"),
});

export type AttemptInput = z.infer<typeof attemptInputSchema>;
export type CreateProblemInput = z.infer<typeof createProblemSchema>;
export type UpdateProblemInput = z.infer<typeof updateProblemSchema>;
export type ListQuery = z.infer<typeof listQuerySchema>;
