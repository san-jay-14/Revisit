import { model, Schema } from "mongoose";

export const PLATFORMS = ["leetcode", "codeforces", "hackerrank", "geeksforgeeks", "codechef", "other"] as const;
export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export const OUTCOMES = ["solved_alone", "solved_with_hints", "failed"] as const;

export const MAX_TOPICS = 8;
export const MAX_TOPIC_LENGTH = 30;
export const MAX_TITLE_LENGTH = 200;
export const MAX_URL_LENGTH = 500;
export const MAX_NOTES_LENGTH = 5000;

export const DEFAULT_EASE = 2.5;
const MIN_EASE = 1.3;

const integer = { validator: Number.isInteger, message: "{PATH} must be an integer" };

function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

const attemptSchema = new Schema(
  {
    attemptedAt: { type: Date, required: true },
    outcome: { type: String, enum: OUTCOMES, required: true },
    timeMinutes: { type: Number, required: true, min: 1, max: 600, validate: integer },
    confidence: { type: Number, required: true, min: 1, max: 5, validate: integer },
    note: { type: String, maxlength: 1000 },
    quality: { type: Number, required: true, min: 0, max: 5, validate: integer },
  },
  { _id: false },
);

const problemSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true },
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: MAX_TITLE_LENGTH },
    url: { type: String, maxlength: MAX_URL_LENGTH },
    platform: { type: String, enum: PLATFORMS, default: "other" },
    difficulty: { type: String, enum: DIFFICULTIES, required: true },
    topics: {
      type: [{ type: String, trim: true, lowercase: true, minlength: 1, maxlength: MAX_TOPIC_LENGTH }],
      default: [],
      validate: { validator: (topics: string[]) => topics.length <= MAX_TOPICS, message: "Too many topics" },
    },
    notes: { type: String, maxlength: MAX_NOTES_LENGTH },
    attempts: { type: [attemptSchema], default: [] },
    ease: { type: Number, default: DEFAULT_EASE, min: MIN_EASE, set: roundToTwoDecimals },
    intervalDays: { type: Number, default: 0 },
    repetitions: { type: Number, default: 0 },
    nextReviewAt: { type: Date, default: null },
    lastReviewedAt: { type: Date, default: null },
    version: { type: Number, default: 0, validate: integer },
  },
  { timestamps: true },
);

problemSchema.index({ userId: 1, nextReviewAt: 1 });
// Partial, so problems without a url (never stored as "" or null) do not collide.
problemSchema.index({ userId: 1, url: 1 }, { unique: true, partialFilterExpression: { url: { $type: "string" } } });

export const Problem = model("Problem", problemSchema);
