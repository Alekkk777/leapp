import { useCallback, useEffect, useRef, useState } from "react";
import { IntegrationType } from "../../../../core/src/models/integration-type";
import type { DashboardWorkspaceModel } from "../../routes/use-dashboard-workspace";
import { useUiState, type Toast } from "../../state/ui-state";
import { I } from "../icons";
import { AddSessionModal } from "../modals/AddSessionModal";
import { EditSessionModal } from "../modals/EditSessionModal";
import { TweaksPanel } from "../TweaksPanel";
import { SessionWorkspace } from "./SessionWorkspace";
import { WorkspaceStatusStrip } from "./WorkspaceStatusStrip";
import type { CreateSessionRequest } from "../../data/session-types";
import { AWS_REGIONS } from "../../data/session-types";

// ── TitleBar ──────────────────────────────────────────────────────────────────

type TitleBarProps = {
  onNew: () => void;
  onRefresh: () => void;
  onTweaks: () => void;
};

function TitleBar({ onNew, onRefresh, onTweaks }: TitleBarProps) {
  return (
    <div className="titlebar">
      <div className="brand">
        <div className="brand-mark">L</div>
        <span>leapp</span>
        <span style={{ color: "var(--fg-3)", fontFamily: "JetBrains Mono, monospace", fontSize: 11, marginLeft: 2 }}>
          v2.0
        </span>
      </div>
      <div className="crumbs" style={{ marginLeft: 20 }}>
        <span>workspace</span>
        <span className="sep">/</span>
        <strong>sessions</strong>
      </div>
      <div className="spacer" />
      <div className="titlebar-actions">
        <button className="icon-btn" title="Refresh workspace" onClick={onRefresh}>{I.refresh}</button>
        <button className="icon-btn" title="Notifications">{I.bell}</button>
        <button className="icon-btn" title="Help">{I.question}</button>
        <button className="icon-btn" title="Tweaks / settings" onClick={onTweaks}>{I.cog}</button>
      </div>
    </div>
  );
}

// ── Sidebar ───────────────────────────────────────────────────────────────────

type SidebarProps = {
  workspace: DashboardWorkspaceModel;
  onToast: (ttl: string, msg: string, kind?: "warn" | "err") => void;
  onTweaks: () => void;
};

function Sidebar({ workspace, onToast, onTweaks }: SidebarProps) {
  const { snapshot, filters, metrics, actions } = workspace;
  const [showAddForm, setShowAddForm]       = useState(false);
  const [busyIntId, setBusyIntId]           = useState<string | null>(null);
  const [newAlias, setNewAlias]             = useState("");
  const [newUrl, setNewUrl]                 = useState("");
  const [newRegion, setNewRegion]           = useState("eu-west-1");
  const [showAccPopover, setShowAccPopover] = useState(false);
  const accRef = useRef<HTMLDivElement>(null);

  // Close account popover on outside click
  useEffect(() => {
    if (!showAccPopover) return;
    const handler = (e: MouseEvent) => {
      if (accRef.current && !accRef.current.contains(e.target as Node)) {
        setShowAccPopover(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showAccPopover]);

  // Compute per-provider session counts from the full snapshot
  const allSessions = snapshot.sessions;
  const azureCount = allSessions.filter((s) => s.type === "azure").length;
  const gcpCount   = allSessions.filter((s) => s.type === "google").length;

  const awsIntegrations = snapshot.integrations.filter(
    (i) => i.type === IntegrationType.awsSso
  );

  const isAll    = filters.visibilityFilter === "ALL" && filters.providerFilter === "ALL" && filters.sortKey !== "started";
  const isRecent = filters.visibilityFilter === "ALL" && filters.providerFilter === "ALL" && filters.sortKey === "started";
  const isActive = filters.visibilityFilter === "ACTIVE" && filters.providerFilter === "ALL";
  const isAws    = filters.providerFilter === "AWS";
  const isAzure  = filters.providerFilter === "AZURE";
  const isGcp    = filters.providerFilter === "GCP";

  const runIntegration = async (id: string, label: string, fn: () => Promise<any>) => {
    setBusyIntId(id);
    try {
      const result = await fn();
      if (result && typeof result.added === "number") {
        onToast(`${label} complete`, `+${result.added} added · −${result.deleted} removed`);
      } else {
        onToast(label, "Done");
      }
    } catch (err: any) {
      onToast(`${label} failed`, err?.message ?? "Unknown error", "err");
    } finally {
      setBusyIntId(null);
    }
  };

  const handleCreateIntegration = async () => {
    if (!newAlias.trim() || !newUrl.trim()) {
      onToast("Missing fields", "Alias and portal URL are required", "warn");
      return;
    }
    try {
      await actions.createIntegration({ alias: newAlias.trim(), portalUrl: newUrl.trim(), region: newRegion });
      setShowAddForm(false);
      setNewAlias(""); setNewUrl(""); setNewRegion("eu-west-1");
      onToast("Integration added", newAlias.trim());
    } catch (err: any) {
      onToast("Create failed", err?.message ?? "Unknown error", "err");
    }
  };

  return (
    <aside className="side">
      {/* Workspace section */}
      <div className="side-section">
        <div className="side-label">Workspace</div>
        <div
          className={"nav-item " + (isAll ? "is-active" : "")}
          onClick={() => { filters.setVisibilityFilter("ALL"); filters.setProviderFilter("ALL"); filters.setSortKey("status"); }}
        >
          {I.folder} <span>All sessions</span>
          <span className="count mono">{allSessions.length}</span>
        </div>
        <div
          className={"nav-item " + (isActive ? "is-active" : "")}
          onClick={() => { filters.setVisibilityFilter("ACTIVE"); filters.setProviderFilter("ALL"); filters.setSortKey("status"); }}
        >
          {I.bolt} <span>Active</span>
          <span className="count mono">{metrics.activeSessionsCount}</span>
        </div>
        <div
          className={"nav-item " + (isRecent ? "is-active" : "")}
          onClick={() => { filters.setVisibilityFilter("ALL"); filters.setProviderFilter("ALL"); filters.setSortKey("started"); }}
        >
          {I.history} <span>Recent</span>
          <span className="count mono">{allSessions.length}</span>
        </div>
      </div>

      {/* Providers section */}
      <div className="side-section">
        <div className="side-label"><span>Providers</span></div>
        <div
          className={"nav-item " + (isAws ? "is-active" : "")}
          onClick={() => { filters.setVisibilityFilter("ALL"); filters.setProviderFilter("AWS"); filters.setSortKey("status"); }}
        >
          <span className="nav-dot aws" />
          AWS
          <span className="count mono">{metrics.awsSessionsCount}</span>
        </div>
        <div
          className={"nav-item " + (isAzure ? "is-active" : "")}
          onClick={() => { filters.setVisibilityFilter("ALL"); filters.setProviderFilter("AZURE"); filters.setSortKey("status"); }}
        >
          <span className="nav-dot azure" />
          Azure
          <span className="count mono">{azureCount}</span>
        </div>
        <div
          className={"nav-item " + (isGcp ? "is-active" : "")}
          onClick={() => { filters.setVisibilityFilter("ALL"); filters.setProviderFilter("GCP"); filters.setSortKey("status"); }}
        >
          <span className="nav-dot gcp" />
          Google Cloud
          <span className="count mono">{gcpCount}</span>
        </div>
      </div>

      {/* Integrations section */}
      <div className="side-section" style={{ flex: "1 1 auto", overflow: "auto" }}>
        <div className="side-label">
          <span>Integrations</span>
          <button onClick={() => setShowAddForm((v) => !v)} title="Add integration">
            {showAddForm ? "✕ cancel" : "+ add"}
          </button>
        </div>

        {/* Inline create form */}
        {showAddForm && (
          <div className="int-form">
            <input className="int-input" placeholder="Alias (e.g. Production)" value={newAlias} onChange={(e) => setNewAlias(e.target.value)} />
            <input className="int-input" placeholder="Portal URL (https://…)" value={newUrl} onChange={(e) => setNewUrl(e.target.value)} />
            <div className="int-input field select" style={{ padding: 0 }}>
              <select value={newRegion} onChange={(e) => setNewRegion(e.target.value)} style={{ width: "100%", padding: "5px 8px" }}>
                {AWS_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <button className="btn primary" style={{ width: "100%", justifyContent: "center" }} onClick={handleCreateIntegration}>
              Create integration
            </button>
          </div>
        )}

        {awsIntegrations.map((integration) => {
          const isBusy = busyIntId === integration.id;
          return (
            <div className="integration-card" key={integration.id}>
              <div className="ico">SSO</div>
              <div className="meta">
                <div className="alias">{integration.alias}</div>
                <div className="sub">{integration.region ?? "—"}</div>
              </div>
              <span
                className={"dot " + (integration.isOnline ? "on" : "")}
                title={integration.isOnline ? "online" : "offline"}
              />
              <div className="int-actions">
                <button
                  className="int-btn"
                  disabled={isBusy}
                  title="Sync sessions from SSO portal"
                  onClick={() => runIntegration(integration.id, "Sync", () => actions.syncIntegration(integration.id))}
                >
                  <span className={isBusy ? "spin" : ""}>{I.refresh}</span>
                  {isBusy ? "" : "sync"}
                </button>
                {integration.isOnline ? (
                  <button
                    className="int-btn"
                    disabled={isBusy}
                    title="Logout from SSO"
                    onClick={() => runIntegration(integration.id, "Logout", () => actions.logoutIntegration(integration.id))}
                  >
                    {I.stop} logout
                  </button>
                ) : null}
                <button
                  className="int-btn int-btn--danger"
                  disabled={isBusy}
                  title="Delete integration"
                  onClick={() => {
                    if (window.confirm(`Delete integration "${integration.alias}"?`)) {
                      runIntegration(integration.id, "Delete", () => actions.deleteIntegration(integration.id));
                    }
                  }}
                >
                  {I.trash}
                </button>
              </div>
            </div>
          );
        })}
        {awsIntegrations.length === 0 && !showAddForm && (
          <div style={{ padding: "6px 8px", color: "var(--fg-3)", fontSize: 11.5 }}>
            No integrations configured.
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="side-foot" ref={accRef}>
        {showAccPopover && (
          <div className="account-popover">
            <div className="account-popover-row">
              <span className="lbl">Workspace</span>
              <span className="val">{snapshot.workspaceFileName || "—"}</span>
            </div>
            <div className="account-popover-row">
              <span className="lbl">Credentials</span>
              <span className="val">{snapshot.workspaceCredentialMethod === "credential-process-method" ? "Process" : "File"}</span>
            </div>
            <div className="account-popover-row">
              <span className="lbl">Region</span>
              <span className="val">{snapshot.defaultRegion || "—"}</span>
            </div>
            <div className="account-popover-sep" />
            <button
              className="account-popover-btn"
              onClick={() => { setShowAccPopover(false); onTweaks(); }}
            >
              {I.cog} Settings &amp; tweaks
            </button>
            <button
              className="account-popover-btn"
              onClick={() => { setShowAccPopover(false); actions.refreshWorkspaceSnapshot(); onToast("Refreshed", "Workspace reloaded"); }}
            >
              {I.refresh} Reload workspace
            </button>
          </div>
        )}
        <div className="avatar">L</div>
        <div className="who">
          <span className="n">Leapp</span>
          <span className="e">desktop v2</span>
        </div>
        <button
          className="icon-btn"
          title="Workspace info"
          onClick={() => setShowAccPopover((v) => !v)}
          style={{ transform: showAccPopover ? "rotate(180deg)" : undefined, transition: "transform .15s" }}
        >
          {I.chev}
        </button>
      </div>
    </aside>
  );
}

// ── Toast stack ───────────────────────────────────────────────────────────────

function ToastStack({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: string) => void }) {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-stack">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={"toast " + (t.kind || "")}
          onClick={() => onDismiss(t.id)}
        >
          <span className="dot" />
          <div>
            <div className="ttl">{t.ttl}</div>
            <div className="msg">{t.msg}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Main view ─────────────────────────────────────────────────────────────────

export function DashboardWorkspaceView({ workspace }: { workspace: DashboardWorkspaceModel }) {
  const { showStatusBar, toasts, pushToast, dismissToast } = useUiState();
  const [showAdd, setShowAdd]       = useState(false);
  const [showTweaks, setShowTweaks] = useState(false);

  // Auto-push toast on backend error
  useEffect(() => {
    if (workspace.snapshot.lastActionError) {
      pushToast({
        ttl: "Action failed",
        msg: workspace.snapshot.lastActionError,
        kind: "err",
      });
    }
  }, [workspace.snapshot.lastActionError, pushToast]);

  // ⌘N / Escape keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setShowAdd(true);
      }
      if (e.key === "/" && document.activeElement?.tagName !== "INPUT") {
        e.preventDefault();
        document.getElementById("global-search")?.focus();
      }
      if (e.key === "Escape") {
        setShowAdd(false);
        setShowTweaks(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleCreate = useCallback(
    (req: CreateSessionRequest) => {
      setShowAdd(false);
      // Session creation is not yet wired in the v2 runtime.
      // The modal collects all required data; wire this to
      // core SessionService.create(req) in a future slice.
      pushToast({
        ttl: "Session creation not yet implemented",
        msg: `type=${req.type} · name=${req["sessionName"] ?? "—"}`,
        kind: "warn",
      });
    },
    [pushToast]
  );

  return (
    <div className="app">
      {/* Title bar */}
      <TitleBar
        onNew={() => setShowAdd(true)}
        onRefresh={workspace.actions.refreshWorkspaceSnapshot}
        onTweaks={() => setShowTweaks((v) => !v)}
      />

      {/* Body: sidebar + main */}
      <div className="body">
        <Sidebar
          workspace={workspace}
          onToast={(ttl, msg, kind) => pushToast({ ttl, msg, kind: kind ?? "" })}
          onTweaks={() => setShowTweaks((v) => !v)}
        />
        <SessionWorkspace
          workspace={workspace}
          onNewSession={() => setShowAdd(true)}
          onToast={(ttl, msg, kind) => pushToast({ ttl, msg, kind: kind ?? "" })}
        />
      </div>

      {/* Status bar */}
      {showStatusBar && <WorkspaceStatusStrip metrics={workspace.metrics} />}

      {/* Add session modal */}
      {showAdd && (
        <AddSessionModal onClose={() => setShowAdd(false)} onCreate={handleCreate} />
      )}

      {/* Toast notifications */}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      {/* Tweaks panel */}
      <TweaksPanel open={showTweaks} onClose={() => setShowTweaks(false)} />
    </div>
  );
}
