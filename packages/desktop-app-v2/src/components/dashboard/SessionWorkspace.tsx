import { useEffect, useRef, useState } from "react";
import type { DashboardWorkspaceModel } from "../../routes/use-dashboard-workspace";
import { I } from "../icons";
import { EditSessionModal } from "../modals/EditSessionModal";
import { SessionRow } from "./SessionRow";

type SessionWorkspaceProps = {
  workspace: DashboardWorkspaceModel;
  onNewSession: () => void;
};

const TABLE_COLS: Array<{
  id: string;
  label: string;
  sortKey?: DashboardWorkspaceModel["filters"]["sortKey"];
}> = [
  { id: "sessionName", label: "Session",      sortKey: "name"    },
  { id: "type",        label: "Type",         sortKey: "type"    },
  { id: "region",      label: "Region",       sortKey: "region"  },
  { id: "account",     label: "Account"                          },
  { id: "role",        label: "Role / Profile", sortKey: "profile" },
  { id: "status",      label: "Status",       sortKey: "status"  },
  { id: "startDateTime", label: "Last used",  sortKey: "started" },
  { id: "_actions",    label: ""                                  },
];

// ── Context menu ──────────────────────────────────────────────────────────────

type ContextMenuState = {
  sessionId: string;
  x: number;
  y: number;
};

type ContextMenuProps = {
  state: ContextMenuState;
  workspace: DashboardWorkspaceModel;
  onClose: () => void;
  onToast: (ttl: string, msg: string, kind?: "warn" | "err") => void;
  onEdit: (sessionId: string) => void;
};

function ContextMenu({ state, workspace, onClose, onToast, onEdit }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { sessionId, x, y } = state;
  const session = workspace.snapshot.sessions.find((s) => s.sessionId === sessionId);
  const row = workspace.sessionRows.find((r) => r.session.sessionId === sessionId);
  const { actions } = workspace;

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", escape);
    };
  }, [onClose]);

  if (!session || !row) return null;

  const isActive  = session.status === 2 || session.status as any === "active";
  const isPending = session.status === 1 || session.status as any === "pending";
  const isInactive = !isActive && !isPending;
  const isAws = session.type !== "azure" && session.type !== "google" && session.type !== "localstack";

  const run = (fn: () => Promise<void>, label: string) => {
    onClose();
    fn().catch((err: Error) => onToast(label + " failed", err.message, "err"));
  };

  // Clamp position to viewport
  const panelW = 220, panelH = 240;
  const cx = x + panelW > window.innerWidth  ? x - panelW : x;
  const cy = y + panelH > window.innerHeight ? y - panelH : y;

  return (
    <div
      ref={ref}
      className="ctx-menu"
      style={{ left: cx, top: cy }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="ctx-label">{row.displayName}</div>

      {isInactive ? (
        <button
          className="ctx-item"
          disabled={row.actionState.isBusy || !row.actionState.canStart}
          onClick={() => run(() => actions.startSession(sessionId), "Start")}
        >
          {I.play} Start session
        </button>
      ) : (
        <button
          className="ctx-item"
          disabled={row.actionState.isBusy || !row.actionState.canStop}
          onClick={() => run(() => actions.stopSession(sessionId), "Stop")}
        >
          {I.stop} Stop session
        </button>
      )}
      <button
        className="ctx-item"
        disabled={row.actionState.isBusy || !row.actionState.canRefresh}
        onClick={() => run(() => actions.refreshSession(sessionId), "Refresh")}
      >
        {I.refresh} Refresh credentials
      </button>

      <div className="ctx-sep" />

      <button
        className="ctx-item"
        disabled={!isAws}
        title={!isAws ? "Only available for AWS sessions" : ""}
        onClick={() => {
          onClose();
          actions.openWebConsole(sessionId)
            .then(() => onToast("Web Console", "Opening in browser…"))
            .catch((err: Error) => onToast("Web Console failed", err.message, "err"));
        }}
      >
        {I.terminal} Open Web Console
      </button>
      <button
        className="ctx-item"
        disabled={!isAws}
        title={!isAws ? "Only available for AWS sessions" : ""}
        onClick={() => {
          onClose();
          actions.copyCredentials(sessionId)
            .then(() => onToast("Copied", "Credentials copied to clipboard"))
            .catch((err: Error) => onToast("Copy failed", err.message, "err"));
        }}
      >
        {I.copy} Copy credentials
      </button>

      <div className="ctx-sep" />

      <button className="ctx-item" onClick={() => { onClose(); onEdit(sessionId); }}>
        {I.cog} Edit session…
      </button>
      <button className="ctx-item" onClick={() => run(() => actions.duplicateSession(sessionId), "Duplicate")}>
        {I.duplicate} Duplicate
      </button>
      <button
        className="ctx-item ctx-item--danger"
        onClick={() => {
          if (window.confirm(`Delete session "${row.displayName}"?`)) {
            onClose();
            actions.deleteSession(sessionId)
              .catch((err: Error) => onToast("Delete failed", err.message, "err"));
          }
        }}
      >
        {I.trash} Delete
      </button>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function SessionWorkspace({ workspace, onNewSession, onToast }: SessionWorkspaceProps & {
  onToast: (ttl: string, msg: string, kind?: "warn" | "err") => void;
}) {
  const { snapshot, actions, filters, sessionRows, sessionWorkspaceEmptyState } = workspace;
  const selectedId = snapshot.sessionSelections[0]?.sessionId;
  const totalCount = snapshot.sessions.length;
  const [contextMenu, setContextMenu]     = useState<ContextMenuState | null>(null);
  const [editSessionId, setEditSessionId] = useState<string | null>(null);

  const editSession = editSessionId
    ? snapshot.sessions.find((s) => s.sessionId === editSessionId) ?? null
    : null;

  const handleContextMenu = (e: React.MouseEvent, sessionId: string) => {
    e.preventDefault();
    setContextMenu({ sessionId, x: e.clientX, y: e.clientY });
  };

  return (
    <div className="main">
      {/* ── Toolbar ── */}
      <div className="toolbar">
        <h1>
          Sessions{" "}
          <span className="count">
            {sessionRows.length}/{totalCount}
          </span>
        </h1>
        <div className="spacer" />

        {/* Search */}
        <div className="search">
          {I.search}
          <input
            id="global-search"
            placeholder="Search sessions, regions, roles…"
            value={filters.searchText}
            onChange={(e) => filters.setSearchText(e.target.value)}
          />
          <span className="kbd">/</span>
        </div>

        {/* New session */}
        <button className="btn primary" onClick={onNewSession}>
          {I.plus} New session <span className="kbd">⌘N</span>
        </button>
      </div>

      {/* ── Filter chips ── */}
      <div className="filters">
        <span style={{ color: "var(--fg-3)", fontSize: 11, marginRight: 6, letterSpacing: ".08em", textTransform: "uppercase" }}>
          Quick:
        </span>
        <button
          className={"chip " + (filters.visibilityFilter === "ALL" && filters.providerFilter === "ALL" ? "is-on" : "")}
          onClick={() => { filters.setVisibilityFilter("ALL"); filters.setProviderFilter("ALL"); }}
        >
          All
        </button>
        <button
          className={"chip " + (filters.visibilityFilter === "ACTIVE" ? "is-on" : "")}
          onClick={() => { filters.setVisibilityFilter("ACTIVE"); filters.setProviderFilter("ALL"); }}
        >
          <span style={{ color: "var(--accent)" }}>●</span> Running
        </button>
        <button
          className={"chip " + (filters.providerFilter === "AWS" ? "is-on" : "")}
          onClick={() => { filters.setVisibilityFilter("ALL"); filters.setProviderFilter("AWS"); }}
        >
          AWS
        </button>
        <button
          className={"chip " + (filters.providerFilter === "AZURE" ? "is-on" : "")}
          onClick={() => { filters.setVisibilityFilter("ALL"); filters.setProviderFilter("AZURE"); }}
        >
          Azure
        </button>
        <button
          className={"chip " + (filters.providerFilter === "GCP" ? "is-on" : "")}
          onClick={() => { filters.setVisibilityFilter("ALL"); filters.setProviderFilter("GCP"); }}
        >
          Google
        </button>
      </div>

      {/* ── Error banner ── */}
      {snapshot.lastActionError && (
        <div className="error-banner">
          <span>{snapshot.lastActionError}</span>
          <button className="btn ghost" style={{ padding: "4px 10px", fontSize: 12 }} onClick={actions.clearLastActionError}>
            Dismiss
          </button>
        </div>
      )}

      {/* ── Sessions table ── */}
      <div className="table-wrap">
        <table className="sessions">
          <thead>
            <tr>
              {TABLE_COLS.map((col) => (
                <th
                  key={col.id}
                  className={col.sortKey && filters.sortKey === col.sortKey ? "is-sorted" : ""}
                  onClick={() => {
                    if (col.sortKey) filters.setSortKey(col.sortKey);
                  }}
                >
                  {col.label}
                  {col.sortKey && filters.sortKey === col.sortKey && (
                    <span className="sort mono">↑</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sessionRows.map((row) => (
              <SessionRow
                key={row.session.sessionId}
                row={row}
                actions={actions}
                selectedId={selectedId}
                onContextMenu={handleContextMenu}
                onToast={onToast}
              />
            ))}
          </tbody>
        </table>

        {sessionRows.length === 0 && sessionWorkspaceEmptyState && (
          <div className="empty">
            <div className="title">{sessionWorkspaceEmptyState.title}</div>
            {sessionWorkspaceEmptyState.description && (
              <div>{sessionWorkspaceEmptyState.description}</div>
            )}
            {sessionWorkspaceEmptyState.kind === "empty" && (
              <div>
                Press <span className="kbd-inline">⌘ N</span> to create your first session.
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Context menu ── */}
      {contextMenu && (
        <ContextMenu
          state={contextMenu}
          workspace={workspace}
          onClose={() => setContextMenu(null)}
          onToast={onToast}
          onEdit={(id) => { setContextMenu(null); setEditSessionId(id); }}
        />
      )}

      {/* ── Edit session modal ── */}
      {editSession && (
        <EditSessionModal
          session={editSession}
          profiles={snapshot.profiles}
          onClose={() => setEditSessionId(null)}
          onSave={(params) => actions.updateSession(editSession.sessionId, params)}
        />
      )}
    </div>
  );
}
