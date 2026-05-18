import { Outlet } from "react-router-dom";

// Shell layout is minimal — each route owns its full-page layout.
// DashboardWorkspaceView renders the complete .app shell (titlebar + body + statusbar).
export function ShellLayout() {
  return <Outlet />;
}
