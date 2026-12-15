import { model, Schema } from "mongoose";

export const DEFAULT_TIMEZONE = "Asia/Kolkata";

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 254 },
    passwordHash: { type: String, required: true },
    timezone: { type: String, default: DEFAULT_TIMEZONE },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const User = model("User", userSchema);
