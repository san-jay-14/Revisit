import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

export function Layout() {
  const { user, logout } = useAuth();
  return (
    <>
      <header className="app-header">
        <strong>Revisit</strong>
        <nav aria-label="Main" className="main-nav">
          <NavLink to="/" end>
            Dashboard
          </NavLink>
          <NavLink to="/problems" end>
            Problems
          </NavLink>
          <NavLink to="/problems/new">Add problem</NavLink>
        </nav>
        <span className="spacer" />
        <span>{user?.email}</span>
        <button type="button" onClick={() => void logout()}>
          Log out
        </button>
      </header>
      <main>
        <Outlet />
      </main>
    </>
  );
}
