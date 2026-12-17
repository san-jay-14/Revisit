import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import * as authApi from "../api/auth";
import { ApiError, setSessionExpiredHandler } from "../api/http";
import type { LoginInput, User } from "../api/types";
import { useToast } from "./useToast";

type Status = "loading" | "ready" | "unreachable";

interface AuthValue {
  user: User | null;
  status: Status;
  retry: () => void;
  login: (input: LoginInput) => Promise<void>;
  register: (input: LoginInput) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [attempt, setAttempt] = useState(0);
  const toast = useToast();

  // Asks the server who the cookie belongs to: this is what keeps a page refresh logged in.
  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    authApi
      .fetchMe()
      .then((me) => {
        if (cancelled) return;
        setUser(me);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setUser(null);
        setStatus(isUnauthenticated(error) ? "ready" : "unreachable");
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // A 401 on any other call means the cookie expired: drop the user so RequireAuth sends them to /login.
  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null);
      toast.info("Your session expired. Log in again.");
    });
    return () => setSessionExpiredHandler(null);
  }, [toast]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  const login = useCallback(async (input: LoginInput) => {
    setUser(await authApi.login(input));
  }, []);

  const register = useCallback(async (input: LoginInput) => {
    setUser(await authApi.register(input));
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({ user, status, retry, login, register, logout }),
    [user, status, retry, login, register, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
