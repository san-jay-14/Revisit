import type { ReactNode } from "react";
import { useAuth } from "../hooks/useAuth";

/** Holds back the routes until the first /auth/me answer is in, so a refresh never flashes the login page. */
export function AuthGate({ children }: { children: ReactNode }) {
  const { status, retry } = useAuth();

  if (status === "loading") return <p className="notice">Loading…</p>;
  if (status === "unreachable") {
    return (
      <div className="notice" role="alert">
        <p>Could not reach the server.</p>
        <button type="button" onClick={retry}>
          Retry
        </button>
      </div>
    );
  }
  return <>{children}</>;
}
