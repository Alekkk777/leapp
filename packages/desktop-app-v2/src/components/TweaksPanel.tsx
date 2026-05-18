import { useRef } from "react";
import { I } from "./icons";
import { useUiState, type Density } from "../state/ui-state";

// ── Controls ──────────────────────────────────────────────────────────────────

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      className="twk-toggle"
      data-on={value ? "1" : "0"}
      role="switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
    >
      <i />
    </button>
  );
}

function SegRadio<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  const n = options.length;
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div className="twk-seg">
      <div
        className="twk-seg-thumb"
        style={{
          left: `calc(2px + ${idx} * (100% - 4px) / ${n})`,
          width: `calc((100% - 4px) / ${n})`,
        }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function ColorChips({
  value,
  options,
  onChange,
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="twk-chips">
      {options.map((color) => (
        <button
          key={color}
          type="button"
          className="twk-chip"
          data-on={value === color ? "1" : "0"}
          style={{ background: color }}
          onClick={() => onChange(color)}
          title={color}
        >
          {value === color && (
            <svg viewBox="0 0 14 14" width={12} height={12} aria-hidden="true">
              <path
                d="M3 7.2 5.8 10 11 4.2"
                fill="none"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                stroke="#000"
              />
            </svg>
          )}
        </button>
      ))}
    </div>
  );
}

// ── Panel ─────────────────────────────────────────────────────────────────────

const ACCENT_OPTIONS = ["#b6f24a", "#6dffb8", "#ffb049", "#6aa9ff", "#ff6a55", "#e2d8ff"];

const DENSITY_OPTIONS: Array<{ value: Density; label: string }> = [
  { value: "compact",     label: "Compact"     },
  { value: "comfortable", label: "Comfortable" },
  { value: "spacious",    label: "Spacious"    },
];

type TweaksPanelProps = {
  open: boolean;
  onClose: () => void;
};

export function TweaksPanel({ open, onClose }: TweaksPanelProps) {
  const { density, accent, showStatusBar, setDensity, setAccent, setShowStatusBar } = useUiState();
  const panelRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef({ x: 16, y: 16 });

  if (!open) return null;

  const onDragStart = (e: React.MouseEvent) => {
    const panel = panelRef.current;
    if (!panel) return;
    const r = panel.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY;
    const startRight  = window.innerWidth  - r.right;
    const startBottom = window.innerHeight - r.bottom;

    const move = (ev: MouseEvent) => {
      offsetRef.current = {
        x: startRight  - (ev.clientX - sx),
        y: startBottom - (ev.clientY - sy),
      };
      if (panel) {
        panel.style.right  = offsetRef.current.x + "px";
        panel.style.bottom = offsetRef.current.y + "px";
      }
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  return (
    <div
      ref={panelRef}
      className="twk-panel"
      style={{ right: offsetRef.current.x, bottom: offsetRef.current.y }}
    >
      {/* Header */}
      <div className="twk-hd" onMouseDown={onDragStart}>
        <b>Tweaks</b>
        <button className="twk-x" aria-label="Close tweaks" onClick={onClose}>
          {I.x}
        </button>
      </div>

      {/* Body */}
      <div className="twk-body">
        {/* Density */}
        <div className="twk-sect">Density</div>
        <div className="twk-row">
          <SegRadio
            value={density}
            options={DENSITY_OPTIONS}
            onChange={setDensity}
          />
        </div>

        {/* Accent color */}
        <div className="twk-sect">Accent Color</div>
        <div className="twk-row">
          <ColorChips value={accent} options={ACCENT_OPTIONS} onChange={setAccent} />
        </div>

        {/* Chrome options */}
        <div className="twk-sect">Chrome</div>
        <div className="twk-row twk-row-h">
          <div className="twk-lbl"><span>Status bar</span></div>
          <Toggle value={showStatusBar} onChange={setShowStatusBar} />
        </div>
      </div>
    </div>
  );
}
