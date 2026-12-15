import type { CookieOptions, Response, RequestHandler } from "express";
import type { Config } from "../config/env";
import { AUTH_COOKIE_NAME } from "../middleware/auth";
import { getUserById, loginUser, registerUser, signToken, type PublicUser } from "../services/auth";

const COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function createAuthController(config: Config) {
  const baseCookieOptions: CookieOptions = {
    httpOnly: true,
    sameSite: "lax",
    secure: config.NODE_ENV === "production",
  };

  function setAuthCookie(res: Response, user: PublicUser): void {
    res.cookie(AUTH_COOKIE_NAME, signToken(user.id, config.JWT_SECRET), {
      ...baseCookieOptions,
      maxAge: COOKIE_MAX_AGE_MS,
    });
  }

  const register: RequestHandler = async (req, res) => {
    const user = await registerUser(req.body);
    setAuthCookie(res, user);
    res.status(201).json(user);
  };

  const login: RequestHandler = async (req, res) => {
    const user = await loginUser(req.body);
    setAuthCookie(res, user);
    res.status(200).json(user);
  };

  const logout: RequestHandler = (_req, res) => {
    res.clearCookie(AUTH_COOKIE_NAME, baseCookieOptions);
    res.status(204).end();
  };

  const me: RequestHandler = async (req, res) => {
    // requireAuth has already set userId on this route
    const user = await getUserById(req.userId!);
    res.status(200).json(user);
  };

  return { register, login, logout, me };
}
