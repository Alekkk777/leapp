import { SessionStatus } from "../../../../core/src/models/session-status";
import { SessionType } from "../../../../core/src/models/session-type";
import { I, ProviderLogo } from "../icons";
import type { DashboardWorkspaceModel } from "../../routes/use-dashboard-workspace";
import { formatStartedAt } from "../../routes/use-dashboard-workspace";

type SessionRowProps = {
  row: DashboardWorkspaceModel["sessionRows"][number];
  actions: DashboardWorkspaceModel["actions"];
  selectedId: string | undefined;
  onContextMenu: (e: React.MouseEvent, sessionId: string) => void;
  onToast: (ttl: string, msg: string, kind?: "warn" | "err") => void;
};

// Maps core SessionType to the visual provider code shown in TypeBadge
function providerCode(type: SessionType): { code: string; cls: string } {
  if (type === SessionType.azure)      return { code: "az",  cls: "azure" };
  if (type === SessionType.google)     return { code: "gcp", cls: "gcp"   };
  if (type === SessionType.localstack) return { code: "ls",  cls: ""      };
  return { code: "aws", cls: "aws" };
}

function providerKey(type: SessionType): string {
  if (type === SessionType.azure)  return "azure";
  if (type === SessionType.google) return "gcp";
  return "aws";
}

function fmtElapsed(iso?: string): string {
  if (!iso) return "—";
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60)    return `${Math.floor(diff)}s ago`;
  if (diff < 3600)  return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ${Math.floor((diff % 3600) / 60)}m ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function StatusPill({ status }: { status: SessionStatus }) {
  if (status === SessionStatus.active)  return <span className="pill active"><span className="dot"/>ACTIVE</span>;
  if (status === SessionStatus.pending) return <span className="pill pending"><span className="dot"/>PENDING</span>;
  return <span className="pill inactive"><span className="dot"/>INACTIVE</span>;
}

function TypeBadge({ type }: { type: SessionType }) {
  const { code, cls } = providerCode(type);
  const label = type.replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase());
  return (
    <span className="type-badge">
      <span className={"logo " + cls}>{code}</span>
      <span>{label}</span>
    </span>
  );
}

export function SessionRow({ row, actions, selectedId, onContextMenu, onToast }: SessionRowProps) {
  const { session } = row;
  const isSelected = session.sessionId === selectedId;
  const isActive  = session.status === SessionStatus.active;
  const isPending = session.status === SessionStatus.pending;
  const isBusy    = row.actionState.isBusy;
  const isAws = session.type !== SessionType.azure && session.type !== SessionType.google && session.type !== SessionType.localstack;

  const runAction = (fn: () => Promise<void>, label: string) => {
    fn().catch((err: Error) => onToast(label + " failed", err.message, "err"));
  };

  return (
    <tr
      className={isSelected ? "is-selected" : ""}
      onClick={() => actions.selectSession(session.sessionId)}
      onContextMenu={(e) => onContextMenu(e, session.sessionId)}
    >
      {/* Session name */}
      <td>
        <div className="name">
          <ProviderLogo provider={providerKey(session.type)} size={16} />
          <span style={{ fontWeight: isActive ? 600 : 500 }}>{row.displayName}</span>
          {row.identityHint && (
            <span style={{ color: "var(--fg-3)", fontSize: 11, fontFamily: "JetBrains Mono, monospace" }}>
              {row.identityHint}
            </span>
          )}
        </div>
      </td>

      {/* Type badge */}
      <td><TypeBadge type={session.type} /></td>

      {/* Region */}
      <td><span className="region">{session.region}</span></td>

      {/* Identity / account */}
      <td>
        <span className="mono" style={{ color: "var(--fg-2)", fontSize: 11.5 }}>
          {row.identityLabel}
        </span>
      </td>

      {/* Profile */}
      <td>
        <span className="mono" style={{ color: "var(--fg-1)", fontSize: 11.5 }}>
          {row.profileName}
        </span>
      </td>

      {/* Status pill */}
      <td><StatusPill status={session.status} /></td>

      {/* Last used */}
      <td>
        <span className="last-used">
          {isActive
            ? fmtElapsed(session.startDateTime)
            : isPending
            ? "starting…"
            : formatStartedAt(session.startDateTime) === "Never started"
            ? "—"
            : fmtElapsed(session.startDateTime)}
        </span>
      </td>

      {/* Row actions */}
      <td>
        <div className="row-actions" onClick={(e) => e.stopPropagation()}>
          {/* Start / Stop */}
          {isActive || isPending ? (
            <button
              className="play-btn stop"
              disabled={isBusy || !row.actionState.canStop}
              title={row.actionState.stopReason ?? "Stop session"}
              onClick={() => runAction(() => actions.stopSession(session.sessionId), "Stop")}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                {row.actionState.isStopping ? (
                  <span className="spin" style={{ display: "inline-block" }}>{I.refresh}</span>
                ) : I.stop}
                {row.actionState.isStopping ? "stopping" : "stop"}
              </span>
            </button>
          ) : (
            <button
              className="play-btn"
              disabled={isBusy || !row.actionState.canStart}
              title={row.actionState.startReason ?? "Start session"}
              onClick={() => runAction(() => actions.startSession(session.sessionId), "Start")}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                {row.actionState.isStarting ? (
                  <span className="spin" style={{ display: "inline-block" }}>{I.refresh}</span>
                ) : I.play}
                {row.actionState.isStarting ? "starting" : "start"}
              </span>
            </button>
          )}

          {/* Refresh */}
          <button
            className="icon-btn"
            title={row.actionState.refreshReason ?? "Refresh credentials"}
            disabled={isBusy || !row.actionState.canRefresh}
            onClick={() => runAction(() => actions.refreshSession(session.sessionId), "Refresh")}
          >
            <span className={row.actionState.isRefreshing ? "spin" : ""}>{I.refresh}</span>
          </button>

          {/* Copy credentials */}
          <button
            className="icon-btn"
            title={isAws ? "Copy credentials to clipboard" : "Only available for AWS sessions"}
            disabled={!isAws}
            onClick={() => {
              actions.copyCredentials(session.sessionId)
                .then(() => onToast("Copied", "Credentials copied to clipboard"))
                .catch((err: Error) => onToast("Copy failed", err.message, "err"));
            }}
          >
            {I.copy}
          </button>

          {/* Web console */}
          <button
            className="icon-btn"
            title={isAws ? "Open AWS Web Console" : "Only available for AWS sessions"}
            disabled={!isAws}
            onClick={() => {
              actions.openWebConsole(session.sessionId)
                .then(() => onToast("Web Console", "Opening in browser…"))
                .catch((err: Error) => onToast("Web Console failed", err.message, "err"));
            }}
          >
            {I.terminal}
          </button>

          {/* More (context menu) */}
          <button
            className="icon-btn"
            title="More options"
            onClick={(e) => { e.stopPropagation(); onContextMenu(e, session.sessionId); }}
          >
            {I.more}
          </button>
        </div>
      </td>
    </tr>
  );
}
