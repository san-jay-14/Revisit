import type { ReactNode } from "react";
import { Logo } from "./Icon";

/** The curve behind the brand panel: memory decays, a review lifts it back up. */
function ForgettingCurve() {
  return (
    <svg className="curve" viewBox="0 0 400 160" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path className="curve-line" vectorEffect="non-scaling-stroke" d="M0 20 C 40 20, 60 140, 110 140 L 110 40 C 150 40, 170 140, 230 140 L 230 70 C 280 70, 300 140, 400 140" />
      <circle className="curve-dot" cx="110" cy="40" r="5" />
      <circle className="curve-dot" cx="230" cy="70" r="5" />
    </svg>
  );
}

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}

/** Login and register: a brand panel beside the form on wide screens, the form alone on narrow ones. */
export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <div className="auth-shell">
      <aside className="auth-brand">
        <div className="brand-row">
          <Logo size={34} />
          <span className="brand-name">Revisit</span>
        </div>
        <ForgettingCurve />
        <div>
          <p className="auth-pitch">Solve it once. Remember it for good.</p>
          <p className="auth-sub">Log each attempt and Revisit schedules the next review just before you would forget.</p>
        </div>
      </aside>
      <main className="auth-page">
        <div className="auth-card">
          <div className="brand-row auth-mobile-brand">
            <Logo size={30} />
            <span className="brand-name">Revisit</span>
          </div>
          <h1>{title}</h1>
          <p className="muted auth-subtitle">{subtitle}</p>
          {children}
          <p className="auth-footer">{footer}</p>
        </div>
      </main>
    </div>
  );
}
