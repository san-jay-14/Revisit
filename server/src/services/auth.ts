import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { isValidObjectId } from "mongoose";
import { AppError } from "../errors";
import { User } from "../models/User";
import type { LoginInput, RegisterInput } from "../schemas/auth";

const BCRYPT_COST = 12;
const TOKEN_LIFETIME = "7d";
const TOKEN_ALGORITHM = "HS256";
const DUPLICATE_KEY_CODE = 11000;
const INVALID_CREDENTIALS_MESSAGE = "Invalid email or password";

// Compared against when the email is unknown, so both failures take about the same time.
const dummyHash = bcrypt.hash("not-a-real-password", BCRYPT_COST);

export interface PublicUser {
  id: string;
  email: string;
  timezone: string;
}

function toPublicUser(user: { id: string; email: string; timezone: string }): PublicUser {
  return { id: user.id, email: user.email, timezone: user.timezone };
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === DUPLICATE_KEY_CODE;
}

export async function registerUser(input: RegisterInput): Promise<PublicUser> {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
  try {
    const user = await User.create({
      email: input.email,
      passwordHash,
      ...(input.timezone && { timezone: input.timezone }),
    });
    return toPublicUser(user);
  } catch (error) {
    if (isDuplicateKeyError(error)) throw new AppError("CONFLICT", "Email already registered");
    throw error;
  }
}

export async function loginUser(input: LoginInput): Promise<PublicUser> {
  const user = await User.findOne({ email: input.email });
  const matches = await bcrypt.compare(input.password, user ? user.passwordHash : await dummyHash);
  if (!user || !matches) throw new AppError("UNAUTHENTICATED", INVALID_CREDENTIALS_MESSAGE);
  return toPublicUser(user);
}

export async function getUserById(userId: string): Promise<PublicUser> {
  const user = isValidObjectId(userId) ? await User.findById(userId) : null;
  if (!user) throw new AppError("UNAUTHENTICATED", "Not authenticated");
  return toPublicUser(user);
}

export function signToken(userId: string, secret: string): string {
  return jwt.sign({ sub: userId }, secret, { algorithm: TOKEN_ALGORITHM, expiresIn: TOKEN_LIFETIME });
}

export function verifyToken(token: string, secret: string): string {
  try {
    const payload = jwt.verify(token, secret, { algorithms: [TOKEN_ALGORITHM] });
    if (typeof payload === "object" && typeof payload.sub === "string") return payload.sub;
  } catch {
    // fall through to the same error as a missing subject
  }
  throw new AppError("UNAUTHENTICATED", "Not authenticated");
}
