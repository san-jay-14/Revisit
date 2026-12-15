import type { RequestHandler } from "express";
import { AppError } from "../errors";
import { verifyToken } from "../services/auth";

export const AUTH_COOKIE_NAME = "token";

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export function requireAuth(jwtSecret: string): RequestHandler {
  return (req, _res, next) => {
    const token: unknown = req.cookies?.[AUTH_COOKIE_NAME];
    if (typeof token !== "string") return next(new AppError("UNAUTHENTICATED", "Not authenticated"));
    req.userId = verifyToken(token, jwtSecret);
    next();
  };
}
