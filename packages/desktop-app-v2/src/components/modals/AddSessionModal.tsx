import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { I, ProviderLogo } from "../icons";
import {
  accessMethods,
  buildCreateSessionRequest,
  providerMeta,
  sessionTypeLabel,
  validateFields,
  type AccessField,
  type CreateSessionRequest,
  type ProviderKey,
} from "../../data/session-types";

// ── Field renderer ────────────────────────────────────────────────────────────

type FieldProps = {
  f: AccessField;
  value: string;
  onChange: (v: string) => void;
  error?: string;
};

function Field({ f, value, onChange, error }: FieldProps) {
  const [focus, setFocus] = useState(false);
  const cls = "field " + (focus ? "is-focus " : "") + (error ? "is-error " : "");

  if (f.type === "info") {
    return (
      <div style={{
        padding: "10px 12px", border: "1px solid var(--line)", borderRadius: 6,
        background: "#101113", color: "var(--fg-2)", fontSize: 12, lineHeight: 1.5,
      }}>
        {f.help}
      </div>
    );
  }

  if (f.type === "select") {
    return (
      <div className={cls + " select"}>
        <select
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
        >
          {!value && <option value="">{`Select ${f.label.toLowerCase()}…`}</option>}
          {(f.options ?? []).map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
        <span className="chev">{I.chev}</span>
      </div>
    );
  }

  if (f.type === "file") {
    return (
      <div className={cls}>
        <input
          type="text"
          placeholder="No file selected — drop or browse"
          value={value || ""}
          readOnly
          className="mono"
          style={{ fontSize: 11.5 }}
        />
        <button className="btn ghost" style={{ padding: "2px 8px", fontSize: 11 }}
          onClick={() => onChange("service-account.json")}>
          Browse…
        </button>
      </div>
    );
  }

  return (
    <div className={cls}>
      <input
        type={f.type === "password" ? "password" : "text"}
        value={value ?? ""}
        placeholder={f.placeholder}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        className={f.mono ? "mono" : ""}
        style={f.mono ? { fontSize: 11.5 } : {}}
      />
      {f.id === "idpUrl" && value && (
        <span className="suffix mono" style={{ fontSize: 10.5 }}>SAML</span>
      )}
    </div>
  );
}

// ── Step 0: Provider picker ───────────────────────────────────────────────────

function ProviderPicker({ value, onChange }: { value: ProviderKey; onChange: (v: ProviderKey) => void }) {
  return (
    <div>
      <p style={{ margin: "6px 0 0", color: "var(--fg-2)", fontSize: 12.5 }}>
        Pick the cloud provider for this session. Each provider exposes a different set of access methods.
      </p>
      <div className="provider-grid">
        {(["aws", "azure", "gcp"] as ProviderKey[]).map((p) => {
          const m = providerMeta[p];
          return (
            <button key={p} className={"provider-card " + (value === p ? "on" : "")} onClick={() => onChange(p)}>
              <div className="logo"><ProviderLogo provider={p} size={22} /></div>
              <div>
                <div className="t">{m.name}</div>
                <div className="d">{m.desc}</div>
              </div>
              <div className="check">{value === p && <span style={{ fontSize: 11 }}>{I.check}</span>}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Step 1: Access method picker ──────────────────────────────────────────────

function MethodPicker({ provider, value, onChange }: {
  provider: ProviderKey;
  value: string;
  onChange: (v: string) => void;
}) {
  const methods = accessMethods[provider] ?? [];
  return (
    <div style={{ padding: "12px 0 4px" }}>
      <div className="form-grid" style={{ paddingTop: 0 }}>
        <label>Access method</label>
        <div className="select field">
          <select value={value} onChange={(e) => onChange(e.target.value)}>
            {methods.map((m) => (
              <option key={m.sessionType} value={m.sessionType}>{m.label}</option>
            ))}
          </select>
          <span className="chev">{I.chev}</span>
        </div>
        <div className="help">
          Not sure what method to use?{" "}
          <a href="#" onClick={(e) => e.preventDefault()}>Learn more →</a>
        </div>
      </div>
    </div>
  );
}

// ── Main modal ────────────────────────────────────────────────────────────────

type AddSessionModalProps = {
  onClose: () => void;
  onCreate: (req: CreateSessionRequest) => void;
};

export function AddSessionModal({ onClose, onCreate }: AddSessionModalProps) {
  const [step, setStep]         = useState(0);
  const [provider, setProvider] = useState<ProviderKey>("aws");
  const [method, setMethod]     = useState("awsIamRoleFederated");
  const [values, setValues]     = useState<Record<string, string>>({ region: "us-east-1" });
  const [submitting, setSubmitting] = useState(false);
  const scrimRef = useRef<HTMLDivElement>(null);

  // Reset method when provider changes
  useEffect(() => {
    const list = accessMethods[provider] ?? [];
    const methodExists = list.some((m) => m.sessionType === method);
    if (!methodExists) {
      const first = list[0];
      if (first) {
        setMethod(first.sessionType);
        const regionField = first.fields.find((f) => f.id === "region");
        setValues((v) => ({ ...v, region: regionField?.default ?? "us-east-1" }));
      }
    }
  }, [provider, method]);

  const fields = useMemo(() => {
    const m = (accessMethods[provider] ?? []).find((x) => x.sessionType === method);
    return m?.fields ?? [];
  }, [provider, method]);

  // Seed default values
  useEffect(() => {
    setValues((v) => {
      const next = { ...v };
      for (const f of fields) {
        if (next[f.id] === undefined && f.default !== undefined) {
          next[f.id] = f.default;
        }
      }
      return next;
    });
  }, [fields]);

  const errors   = useMemo(() => validateFields(fields, values), [fields, values]);
  const canSubmit = Object.keys(errors).length === 0 && fields.some((f) => f.type !== "info");

  const submit = useCallback(async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    const req = buildCreateSessionRequest(provider, method, values);
    if (req) onCreate(req);
    setSubmitting(false);
  }, [canSubmit, onCreate, provider, method, values]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && step === 2) void submit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, step, submit]);

  const next = () => setStep((s) => Math.min(s + 1, 2));
  const prev = () => setStep((s) => Math.max(s - 1, 0));

  return (
    <div
      ref={scrimRef}
      className="modal-scrim"
      onMouseDown={(e) => e.target === scrimRef.current && onClose()}
    >
      <div className="modal">
        {/* Header */}
        <div className="modal-head">
          <div className="provider-logo"><ProviderLogo provider={provider} size={20} /></div>
          <h2>
            {step === 0 && "New session"}
            {step === 1 && `${providerMeta[provider].name} · session`}
            {step === 2 && `${providerMeta[provider].name} · ${sessionTypeLabel[method] ?? ""}`}
          </h2>
          <span className="sub mono">step {step + 1}/3</span>
          <button className="modal-close" onClick={onClose} aria-label="Close">{I.x}</button>
        </div>

        {/* Body */}
        <div className="modal-body">
          {step === 0 && <ProviderPicker value={provider} onChange={setProvider} />}
          {step === 1 && <MethodPicker provider={provider} value={method} onChange={setMethod} />}
          {step === 2 && (
            <form
              className="form-grid"
              onSubmit={(e) => { e.preventDefault(); void submit(); }}
            >
              {fields.map((f, i) => (
                <div key={f.id + i} style={{ display: "contents" }}>
                  {f.type !== "info" && (
                    <label>
                      {f.label}
                      {f.required && <span style={{ color: "var(--accent)" }}>*</span>}
                    </label>
                  )}
                  <div style={f.type === "info" ? { gridColumn: "1/-1" } : {}}>
                    <Field
                      f={f}
                      value={values[f.id] ?? ""}
                      error={errors[f.id]}
                      onChange={(v) => setValues((s) => ({ ...s, [f.id]: v }))}
                    />
                    {errors[f.id] && (
                      <div className="field-error">{errors[f.id]}</div>
                    )}
                  </div>
                </div>
              ))}
              {fields.length === 0 && (
                <div style={{ gridColumn: "1/-1", color: "var(--fg-3)", padding: "20px 0", textAlign: "center" }}>
                  No fields configured for this access method.
                </div>
              )}
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="modal-foot">
          {step > 0 ? (
            <button className="btn ghost" onClick={prev}>← Back</button>
          ) : (
            <span />
          )}
          <div className="step-dots">
            <span className={step === 0 ? "on" : step > 0 ? "done" : ""} />
            <span className={step === 1 ? "on" : step > 1 ? "done" : ""} />
            <span className={step === 2 ? "on" : ""} />
          </div>
          <div className="spacer" />
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          {step < 2 ? (
            <button className="btn primary" onClick={next}>
              Continue {I.chevR}
            </button>
          ) : (
            <button className="btn primary" onClick={() => void submit()} disabled={!canSubmit || submitting}>
              {submitting ? "Creating…" : "Create session"}
              {!submitting && <span className="kbd">⌘↵</span>}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
