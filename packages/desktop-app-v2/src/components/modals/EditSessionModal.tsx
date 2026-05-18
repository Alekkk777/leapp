import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "../../../../core/src/models/session";
import { SessionType } from "../../../../core/src/models/session-type";
import type { SessionUpdateParams } from "../../runtime/session-action-controller";
import { AWS_REGIONS } from "../../data/session-types";
import { I } from "../icons";

type EditSessionModalProps = {
  session: Session;
  profiles: Array<{ id: string; name: string }>;
  onClose: () => void;
  onSave: (params: SessionUpdateParams) => Promise<void>;
};

export function EditSessionModal({ session, profiles, onClose, onSave }: EditSessionModalProps) {
  const [sessionName, setSessionName]         = useState(session.sessionName);
  const [region, setRegion]                   = useState(session.region ?? "us-east-1");
  const [profileId, setProfileId]             = useState((session as any).profileId ?? "");
  const [roleArn, setRoleArn]                 = useState((session as any).roleArn ?? "");
  const [idpArn, setIdpArn]                   = useState((session as any).idpArn ?? "");
  const [roleSessionName, setRoleSessionName] = useState((session as any).roleSessionName ?? "");
  const [saving, setSaving]                   = useState(false);
  const [error, setError]                     = useState<string | null>(null);
  const scrimRef = useRef<HTMLDivElement>(null);

  const isFederated       = session.type === SessionType.awsIamRoleFederated;
  const isChained         = session.type === SessionType.awsIamRoleChained;
  const isSsoRole         = session.type === SessionType.awsSsoRole;
  const showRoleArn       = isFederated || isChained || isSsoRole;
  const showIdpArn        = isFederated;
  const showRoleSession   = isChained;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleSave = useCallback(async () => {
    if (!sessionName.trim()) { setError("Session name is required"); return; }
    setSaving(true);
    setError(null);
    try {
      const params: SessionUpdateParams = {
        sessionName: sessionName.trim(),
        region:           region          || undefined,
        profileId:        profileId       || undefined,
        roleArn:          roleArn         || undefined,
        idpArn:           idpArn          || undefined,
        roleSessionName:  roleSessionName || undefined,
      };
      await onSave(params);
      onClose();
    } catch (err: any) {
      setError(err?.message ?? "Failed to save session");
    } finally {
      setSaving(false);
    }
  }, [sessionName, region, profileId, roleArn, idpArn, roleSessionName, onSave, onClose]);

  return (
    <div
      ref={scrimRef}
      className="modal-scrim"
      onMouseDown={(e) => e.target === scrimRef.current && onClose()}
    >
      <div className="modal">
        {/* Header */}
        <div className="modal-head">
          <h2>Edit session</h2>
          <span className="sub mono" style={{ fontSize: 11, color: "var(--fg-3)" }}>
            {session.type}
          </span>
          <button className="modal-close" onClick={onClose} aria-label="Close">{I.x}</button>
        </div>

        {/* Body */}
        <div className="modal-body">
          <form className="form-grid" onSubmit={(e) => { e.preventDefault(); void handleSave(); }}>

            <label>Session name <span style={{ color: "var(--accent)" }}>*</span></label>
            <div className="field">
              <input
                type="text"
                value={sessionName}
                onChange={(e) => setSessionName(e.target.value)}
                autoFocus
              />
            </div>

            <label>Region</label>
            <div className="field select">
              <select value={region} onChange={(e) => setRegion(e.target.value)}>
                {AWS_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <span className="chev">{I.chev}</span>
            </div>

            {profiles.length > 0 && (
              <>
                <label>Named profile</label>
                <div className="field select">
                  <select value={profileId} onChange={(e) => setProfileId(e.target.value)}>
                    <option value="">— none —</option>
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                  <span className="chev">{I.chev}</span>
                </div>
              </>
            )}

            {showRoleArn && (
              <>
                <label>Role ARN</label>
                <div className="field">
                  <input
                    type="text"
                    value={roleArn}
                    onChange={(e) => setRoleArn(e.target.value)}
                    className="mono"
                    style={{ fontSize: 11.5 }}
                    placeholder="arn:aws:iam::123456789012:role/MyRole"
                    readOnly={isSsoRole}
                  />
                </div>
              </>
            )}

            {showIdpArn && (
              <>
                <label>IDP ARN</label>
                <div className="field">
                  <input
                    type="text"
                    value={idpArn}
                    onChange={(e) => setIdpArn(e.target.value)}
                    className="mono"
                    style={{ fontSize: 11.5 }}
                    placeholder="arn:aws:iam::123456789012:saml-provider/Okta"
                  />
                </div>
              </>
            )}

            {showRoleSession && (
              <>
                <label>Role session name</label>
                <div className="field">
                  <input
                    type="text"
                    value={roleSessionName}
                    onChange={(e) => setRoleSessionName(e.target.value)}
                    placeholder="Optional"
                  />
                </div>
              </>
            )}

          </form>

          {error && (
            <div style={{ color: "#ff6a55", fontSize: 12, marginTop: 8, padding: "0 4px" }}>
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="modal-foot">
          <span />
          <div className="spacer" />
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button
            className="btn primary"
            onClick={() => void handleSave()}
            disabled={saving || !sessionName.trim()}
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>
    </div>
  );
}
