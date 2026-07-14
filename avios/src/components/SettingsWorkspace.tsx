import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { probeEngine } from "../lib/api";
import { notify, resetSettings, saveSettings, useApp } from "../lib/store";
import { Kbd } from "./ui";

function NumberSetting({
  label,
  desc,
  value,
  min,
  max,
  step,
  onCommit,
}: {
  label: string;
  desc: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onCommit: (v: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));

  const commit = () => {
    const parsed = Number(draft);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, parsed));
    setDraft(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };

  return (
    <div className="setting-row">
      <div className="setting-row__info">
        <div className="setting-row__label">{label}</div>
        <div className="setting-row__desc">{desc}</div>
      </div>
      <div className="setting-row__control">
        <input
          className="text-input text-input--num"
          type="number"
          value={draft}
          min={min}
          max={max}
          step={step}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
          }}
          aria-label={label}
        />
      </div>
    </div>
  );
}

const SHORTCUTS: { keys: string[]; desc: string }[] = [
  { keys: ["Ctrl", "K"], desc: "Focus the command input" },
  { keys: ["Alt", "1"], desc: "Command workspace" },
  { keys: ["Alt", "2"], desc: "Activity workspace" },
  { keys: ["Alt", "3"], desc: "Files workspace" },
  { keys: ["Alt", "4"], desc: "Memory workspace" },
  { keys: ["Alt", "5"], desc: "System workspace" },
  { keys: ["Alt", "6"], desc: "Settings workspace" },
  { keys: ["Ctrl", "/"], desc: "Show keyboard shortcuts" },
  { keys: ["Up"], desc: "Previous command (in command input)" },
  { keys: ["Esc"], desc: "Close dialogs and overlays" },
];

export function SettingsWorkspace() {
  const { settings } = useApp();
  const [endpointDraft, setEndpointDraft] = useState(settings.endpoint);
  const [probing, setProbing] = useState(false);

  const commitEndpoint = () => {
    const v = endpointDraft.trim().replace(/\/+$/, "") || "/api";
    setEndpointDraft(v);
    if (v !== settings.endpoint) {
      saveSettings({ endpoint: v });
      notify("info", "Endpoint updated", `Engine requests now target ${v}`);
      void probeEngine();
    }
  };

  return (
    <div className="workspace">
      <div className="workspace__header">
        <h1 className="workspace__title">Settings</h1>
        <span className="workspace__subtitle">Engine connection, generation, and interface</span>
      </div>
      <div className="workspace__body">
        <div className="settings">
          <section className="settings-section">
            <div className="micro-label">Engine</div>
            <div className="setting-row">
              <div className="setting-row__info">
                <div className="setting-row__label">API endpoint</div>
                <div className="setting-row__desc">
                  Base path for the Avi engine API. The dev server proxies /api to
                  http://127.0.0.1:8000.
                </div>
              </div>
              <div className="setting-row__control">
                <input
                  className="text-input text-input--wide"
                  value={endpointDraft}
                  onChange={(e) => setEndpointDraft(e.target.value)}
                  onBlur={commitEndpoint}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitEndpoint();
                  }}
                  spellCheck={false}
                  aria-label="API endpoint"
                />
                <button
                  className="btn"
                  disabled={probing}
                  onClick={() => {
                    setProbing(true);
                    void probeEngine().then((info) => {
                      setProbing(false);
                      if (info) {
                        notify("success", "Engine reachable", `${info.assistant} · ${info.model}`);
                      } else {
                        notify(
                          "error",
                          "Engine unreachable",
                          "Start it with: uvicorn api.server:app --port 8000"
                        );
                      }
                    });
                  }}
                >
                  <RefreshCw size={13} className={probing ? "spin" : undefined} />
                  Probe
                </button>
              </div>
            </div>
          </section>

          <section className="settings-section">
            <div className="micro-label">Generation</div>
            <NumberSetting
              label="Temperature"
              desc="Sampling temperature. 0 is greedy; the model default is 0.7."
              value={settings.temperature}
              min={0}
              max={2}
              step={0.1}
              onCommit={(v) => saveSettings({ temperature: v })}
            />
            <NumberSetting
              label="Top-p"
              desc="Nucleus sampling threshold. The model default is 0.8."
              value={settings.topP}
              min={0.05}
              max={1}
              step={0.05}
              onCommit={(v) => saveSettings({ topP: v })}
            />
            <NumberSetting
              label="Max tokens"
              desc="Maximum new tokens per reply. The model default is 1024."
              value={settings.maxTokens}
              min={16}
              max={8192}
              step={16}
              onCommit={(v) => saveSettings({ maxTokens: Math.round(v) })}
            />
            <div className="setting-row">
              <div className="setting-row__info">
                <div className="setting-row__label">Restore defaults</div>
                <div className="setting-row__desc">
                  Reset endpoint and generation parameters to the values in config.yaml.
                </div>
              </div>
              <div className="setting-row__control">
                <button
                  className="btn"
                  onClick={() => {
                    resetSettings();
                    setEndpointDraft("/api");
                    notify("success", "Settings restored", "Defaults from config.yaml applied.");
                  }}
                >
                  Restore
                </button>
              </div>
            </div>
          </section>

          <section className="settings-section">
            <div className="micro-label">Keyboard shortcuts</div>
            <div className="shortcut-grid" style={{ paddingTop: 6 }}>
              {SHORTCUTS.map((s) => (
                <div key={s.desc} style={{ display: "contents" }}>
                  <span className="shortcut-grid__desc">{s.desc}</span>
                  <span className="shortcut-grid__keys">
                    {s.keys.map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="settings-section">
            <div className="micro-label">About</div>
            <div className="setting-row" style={{ borderBottom: "none" }}>
              <div className="setting-row__info">
                <div className="setting-row__label">AviOS 1.0</div>
                <div className="setting-row__desc">
                  The operating environment for Avi 1.0, an intelligent AI assistant created by KV
                  Avinash Sarma. Powered by Avixr-0.6B, built on the open-weight Qwen3-0.6B
                  foundation model (Apache 2.0, unmodified).
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
