import { ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from "react";

// ── Types ────────────────────────────────────────────────────────────────────

export type Density = "compact" | "comfortable" | "spacious";

export type Toast = {
  id: string;
  ttl: string;
  msg: string;
  kind: "" | "warn" | "err";
};

type UiState = {
  compactMode: boolean;
  navCollapsed: boolean;
  density: Density;
  accent: string;
  showStatusBar: boolean;
  toasts: Toast[];
};

type UiAction =
  | { type: "toggleCompactMode" }
  | { type: "toggleNavCollapsed" }
  | { type: "resetNavigation" }
  | { type: "setDensity"; value: Density }
  | { type: "setAccent"; value: string }
  | { type: "setShowStatusBar"; value: boolean }
  | { type: "pushToast"; toast: Toast }
  | { type: "dismissToast"; id: string };

type UiStateContextValue = UiState & {
  toggleCompactMode: () => void;
  toggleNavCollapsed: () => void;
  resetNavigation: () => void;
  setDensity: (value: Density) => void;
  setAccent: (value: string) => void;
  setShowStatusBar: (value: boolean) => void;
  pushToast: (toast: Omit<Toast, "id">) => void;
  dismissToast: (id: string) => void;
};

// ── Constants ─────────────────────────────────────────────────────────────────

const storageKey = "leapp-desktop-v2-ui-state";

const defaultState: UiState = {
  compactMode: false,
  navCollapsed: false,
  density: "comfortable",
  accent: "#b6f24a",
  showStatusBar: true,
  toasts: [],
};

// ── Reducer ───────────────────────────────────────────────────────────────────

const UiStateContext = createContext<UiStateContextValue | null>(null);

function reducer(state: UiState, action: UiAction): UiState {
  switch (action.type) {
    case "toggleCompactMode":
      return { ...state, compactMode: !state.compactMode };
    case "toggleNavCollapsed":
      return { ...state, navCollapsed: !state.navCollapsed };
    case "resetNavigation":
      return { ...state, navCollapsed: false };
    case "setDensity":
      return { ...state, density: action.value };
    case "setAccent":
      return { ...state, accent: action.value };
    case "setShowStatusBar":
      return { ...state, showStatusBar: action.value };
    case "pushToast":
      return { ...state, toasts: [...state.toasts, action.toast] };
    case "dismissToast":
      return { ...state, toasts: state.toasts.filter((t) => t.id !== action.id) };
    default:
      return state;
  }
}

// ── Persistence helpers ───────────────────────────────────────────────────────

type PersistedState = Omit<UiState, "toasts">;

function readInitialState(): UiState {
  if (typeof window === "undefined") return defaultState;

  try {
    const saved = window.localStorage.getItem(storageKey);
    if (!saved) return defaultState;
    const parsed = JSON.parse(saved) as Partial<PersistedState>;
    return { ...defaultState, ...parsed, toasts: [] };
  } catch {
    return defaultState;
  }
}

function persistState(state: UiState) {
  if (typeof window === "undefined") return;
  const { toasts: _toasts, ...persisted } = state;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(persisted));
  } catch {
    // localStorage unavailable
  }
}

// ── Provider ──────────────────────────────────────────────────────────────────

export function UiStateProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, readInitialState);
  const toastTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Persist on every change (except toasts — ephemeral)
  useEffect(() => {
    persistState(state);
  }, [state]);

  // Apply accent CSS variable
  useEffect(() => {
    document.documentElement.style.setProperty("--accent", state.accent);
  }, [state.accent]);

  // Apply density as font-size on body
  useEffect(() => {
    const size = state.density === "compact" ? "12.5px" : state.density === "spacious" ? "13.5px" : "13px";
    document.body.style.fontSize = size;
  }, [state.density]);

  const pushToast = useCallback((toast: Omit<Toast, "id">) => {
    const id = Math.random().toString(36).slice(2, 10);
    dispatch({ type: "pushToast", toast: { id, ...toast } });
    const timer = setTimeout(() => {
      dispatch({ type: "dismissToast", id });
      toastTimers.current.delete(id);
    }, 3800);
    toastTimers.current.set(id, timer);
  }, []);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimers.current.delete(id);
    }
    dispatch({ type: "dismissToast", id });
  }, []);

  const value = useMemo<UiStateContextValue>(
    () => ({
      ...state,
      toggleCompactMode:  () => dispatch({ type: "toggleCompactMode" }),
      toggleNavCollapsed: () => dispatch({ type: "toggleNavCollapsed" }),
      resetNavigation:    () => dispatch({ type: "resetNavigation" }),
      setDensity:         (v) => dispatch({ type: "setDensity", value: v }),
      setAccent:          (v) => dispatch({ type: "setAccent", value: v }),
      setShowStatusBar:   (v) => dispatch({ type: "setShowStatusBar", value: v }),
      pushToast,
      dismissToast,
    }),
    [state, pushToast, dismissToast]
  );

  return <UiStateContext.Provider value={value}>{children}</UiStateContext.Provider>;
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useUiState() {
  const context = useContext(UiStateContext);
  if (!context) throw new Error("useUiState must be used inside UiStateProvider");
  return context;
}
