import { Bell, Keyboard } from "lucide-react";
import { setState, useApp } from "../lib/store";
import { useNow } from "../lib/metrics";
import { formatClock } from "../lib/format";
import { StatusDot } from "./ui";

export function StatusBar() {
  const { engine, noticeLog, noticesOpen } = useApp();
  const now = useNow(1000);

  const engineTone =
    engine.status === "connected" ? "ok" : engine.status === "offline" ? "bad" : "idle";
  const engineLabel =
    engine.status === "connected"
      ? "Engine online"
      : engine.status === "offline"
        ? "Engine offline"
        : "Probing engine";

  return (
    <header className="statusbar">
      <div className="statusbar__brand">
        <span className="statusbar__wordmark">AviOS</span>
        <span className="statusbar__version">1.0</span>
      </div>

      <div className="statusbar__spacer" />

      <div className="statusbar__item" title={`Last checked ${engine.lastChecked ? formatClock(engine.lastChecked) : "never"}`}>
        <StatusDot tone={engineTone} pulse={engine.status === "checking"} />
        <span>{engineLabel}</span>
        {engine.status === "connected" && engine.latencyMs !== undefined && (
          <span className="mono" style={{ color: "var(--text-2)" }}>
            {Math.round(engine.latencyMs)} ms
          </span>
        )}
      </div>

      <div className="statusbar__divider" />

      <div className="statusbar__item">
        <span className="mono" style={{ color: "var(--text-1)" }}>
          {engine.model ?? "Avixr-2.0"}
        </span>
      </div>

      <div className="statusbar__divider" />

      <button
        className="icon-btn"
        title="Keyboard shortcuts (Ctrl+/)"
        aria-label="Keyboard shortcuts"
        onClick={() => setState((s) => ({ shortcutsOpen: !s.shortcutsOpen }))}
      >
        <Keyboard size={15} />
      </button>

      <button
        className="icon-btn statusbar__bell"
        title="Notifications"
        aria-label="Notifications"
        onClick={() => setState((s) => ({ noticesOpen: !s.noticesOpen }))}
      >
        <Bell size={15} />
        {noticeLog.length > 0 && !noticesOpen && <span className="statusbar__bell-badge" />}
      </button>

      <span className="statusbar__clock">{formatClock(now)}</span>
    </header>
  );
}
