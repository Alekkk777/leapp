import type { DashboardWorkspaceModel } from "../../routes/use-dashboard-workspace";

type StatusBarProps = {
  metrics: DashboardWorkspaceModel["metrics"];
};

export function WorkspaceStatusStrip({ metrics }: StatusBarProps) {
  return (
    <div className="statusbar">
      <span className="green">●</span> backend OK
      <span style={{ color: "var(--fg-3)" }}>·</span>
      <span>
        <span className="green">{metrics.activeSessionsCount}</span> active /{" "}
        {metrics.awsSessionsCount} AWS
      </span>
      <span style={{ color: "var(--fg-3)" }}>·</span>
      <span>
        credential mode: <span className="green">{metrics.credentialModeLabel}</span>
      </span>
      <span style={{ color: "var(--fg-3)" }}>·</span>
      <span>
        workspace:{" "}
        <span className={metrics.workspaceStatusLabel === "loaded" ? "green" : "warn"}>
          {metrics.workspaceStatusLabel}
        </span>
      </span>
      <div className="spacer" />
      <span>{metrics.filteredSessionsCount} shown</span>
      <span style={{ color: "var(--fg-3)" }}>·</span>
      <span>
        {metrics.awsIntegrationsCount} integration{metrics.awsIntegrationsCount !== 1 ? "s" : ""}
      </span>
    </div>
  );
}
