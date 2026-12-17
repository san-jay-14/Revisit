import type { ReactNode } from "react";
import { useAuth } from "../hooks/useAuth";
import { Icon, Logo } from "./Icon";

/** Holds back the routes until the first /auth/me answer is in, so a refresh never flashes the login page. */
export function AuthGate({ children }: { children: ReactNode }) {
  const { status, retry } = useAuth();

  if (status === "loading") {
    return (
      <div className="splash" role="status">
        <Logo size={44} />
        <p className="muted">Loading…</p>
      </div>
    );
  }
  if (status === "unreachable") {
    return (
      <div className="splash">
        <div className="notice card state state-error" role="alert">
          <Icon name="wifi" size={30} />
          <p>Could not reach the server.</p>
          <p className="muted">Check that the server is running and your connection is up, then try again.</p>
          <button type="button" className="primary" onClick={retry}>
            Retry
          </button>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
