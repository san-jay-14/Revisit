import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import { Icon, Logo, type IconName } from "./Icon";

const NAV: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: "/", label: "Dashboard", icon: "dashboard", end: true },
  { to: "/problems", label: "Problems", icon: "list", end: true },
  { to: "/problems/new", label: "Add problem", icon: "plus" },
];

/** True while the browser reports no network. */
function useOffline(): boolean {
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);
  useEffect(() => {
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);
  return offline;
}

export function Layout() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const location = useLocation();
  const offline = useOffline();
  const initial = (user?.email ?? "?").charAt(0).toUpperCase();

  async function handleLogout() {
    await logout();
    toast.info("You are logged out");
  }

  return (
    <div className="shell">
      <header className="app-header">
        <div className="brand-row">
          <Logo />
          <strong className="brand-name">Revisit</strong>
        </div>
        <nav aria-label="Main" className="main-nav">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <span className="spacer" />
        <div className="user-chip">
          <span className="avatar" aria-hidden="true">
            {initial}
          </span>
          <span className="user-email" title={user?.email}>
            {user?.email}
          </span>
        </div>
        <button type="button" className="logout" onClick={() => void handleLogout()}>
          <Icon name="logout" size={18} />
          <span>Log out</span>
        </button>
      </header>
      <main key={location.pathname}>
        {offline && (
          <div className="banner banner-warn" role="status">
            <Icon name="wifi" size={18} />
            <span>You are offline. Changes will not be saved until the connection is back.</span>
          </div>
        )}
        <Outlet />
      </main>
    </div>
  );
}
