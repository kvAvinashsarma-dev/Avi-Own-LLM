import { useState } from "react";
import { Cpu, Gauge, Network, PlayCircle, Server } from "lucide-react";
import { submitCommand } from "../lib/agent";
import { formatBytes, formatTime, formatUptime } from "../lib/format";
import { useNow, useRuntime } from "../lib/metrics";
import { setWorkspace, useApp } from "../lib/store";
import type { LatencySample } from "../lib/types";
import { Sparkline } from "./Sparkline";
import { EmptyState, StatusDot } from "./ui";

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

export function SystemWorkspace() {
  const { engine, latencyHistory, requestLog, settings, bootedAt } = useApp();
  const runtime = useRuntime();
  const [hovered, setHovered] = useState<LatencySample | null>(null);
  useNow(1000);

  const okSamples = latencyHistory
    .filter((s) => s.ms !== null)
    .map((s) => s.ms as number)
    .sort((a, b) => a - b);
  const failures = latencyHistory.filter((s) => s.ms === null).length;
  const avg = okSamples.length > 0 ? okSamples.reduce((a, b) => a + b, 0) / okSamples.length : 0;

  const heapPct =
    runtime.heapUsed !== undefined && runtime.heapLimit
      ? (runtime.heapUsed / runtime.heapLimit) * 100
      : undefined;
  const storagePct =
    runtime.storageUsed !== undefined && runtime.storageQuota
      ? (runtime.storageUsed / runtime.storageQuota) * 100
      : undefined;

  return (
    <div className="workspace">
      <div className="workspace__header">
        <h1 className="workspace__title">System</h1>
        <span className="workspace__subtitle">Engine, interface runtime, and session telemetry</span>
        <div className="workspace__actions">
          <button
            className="btn"
            onClick={() => {
              setWorkspace("command");
              submitCommand("/diagnose");
            }}
          >
            <PlayCircle size={13} />
            Run diagnosis
          </button>
        </div>
      </div>
      <div className="workspace__body">
        <div className="system-grid">
          <section className="panel">
            <div className="panel__head">
              <Server size={14} />
              <span className="panel__title">Engine</span>
              <span className="panel__head-meta">
                {engine.lastChecked ? `checked ${formatTime(engine.lastChecked)}` : "not checked"}
              </span>
            </div>
            <dl className="panel__body">
              <div className="kv-row">
                <dt>Status</dt>
                <dd>
                  <StatusDot
                    tone={
                      engine.status === "connected"
                        ? "ok"
                        : engine.status === "offline"
                          ? "bad"
                          : "idle"
                    }
                    pulse={engine.status === "checking"}
                  />
                  {engine.status === "connected"
                    ? "Connected"
                    : engine.status === "offline"
                      ? "Offline"
                      : "Checking"}
                </dd>
              </div>
              <div className="kv-row">
                <dt>Assistant</dt>
                <dd>{engine.assistant ?? "Avi 1.0"}</dd>
              </div>
              <div className="kv-row">
                <dt>Model</dt>
                <dd>{engine.model ?? "Avixr-2.0"}</dd>
              </div>
              <div className="kv-row">
                <dt>Creator</dt>
                <dd>{engine.creator ?? "KV Avinash Sarma"}</dd>
              </div>
              <div className="kv-row">
                <dt>Endpoint</dt>
                <dd>{settings.endpoint}</dd>
              </div>
              {engine.status === "offline" && (
                <div
                  style={{
                    marginTop: 8,
                    padding: "8px 10px",
                    border: "1px solid var(--border-1)",
                    borderRadius: "var(--radius-m)",
                    background: "var(--bg-2)",
                    fontSize: "var(--fs-micro)",
                    fontFamily: "var(--font-mono)",
                    color: "var(--text-1)",
                    lineHeight: 1.6,
                  }}
                >
                  Engine is not responding. Start it from the project root:
                  <br />
                  uvicorn api.server:app --port 8000
                </div>
              )}
            </dl>
          </section>

          <section className="panel">
            <div className="panel__head">
              <Cpu size={14} />
              <span className="panel__title">Interface runtime</span>
              <span className="panel__head-meta">sampled every 5s</span>
            </div>
            <dl className="panel__body">
              {runtime.heapUsed !== undefined && runtime.heapLimit !== undefined && (
                <>
                  <div className="kv-row">
                    <dt>JS heap</dt>
                    <dd>
                      {formatBytes(runtime.heapUsed)} of {formatBytes(runtime.heapLimit)}
                    </dd>
                  </div>
                  <div className="meter">
                    <div
                      className={`meter__fill${heapPct !== undefined && heapPct > 80 ? " meter__fill--warn" : ""}`}
                      style={{ width: `${Math.min(100, heapPct ?? 0).toFixed(1)}%` }}
                    />
                  </div>
                </>
              )}
              {runtime.storageQuota !== undefined && runtime.storageQuota > 0 && (
                <>
                  <div className="kv-row">
                    <dt>Local storage</dt>
                    <dd>
                      {formatBytes(runtime.storageUsed ?? 0)} of {formatBytes(runtime.storageQuota)}
                    </dd>
                  </div>
                  <div className="meter">
                    <div
                      className="meter__fill"
                      style={{ width: `${Math.min(100, Math.max(0.5, storagePct ?? 0)).toFixed(1)}%` }}
                    />
                  </div>
                </>
              )}
              <div className="kv-row">
                <dt>CPU threads</dt>
                <dd>{runtime.cores ?? "unknown"}</dd>
              </div>
              <div className="kv-row">
                <dt>Network</dt>
                <dd>
                  <StatusDot tone={runtime.online ? "ok" : "bad"} />
                  {runtime.online ? "Online" : "Offline"}
                </dd>
              </div>
              <div className="kv-row">
                <dt>Session uptime</dt>
                <dd>{formatUptime(bootedAt)}</dd>
              </div>
            </dl>
          </section>

          <section className="panel panel--wide">
            <div className="panel__head">
              <Gauge size={14} />
              <span className="panel__title">Engine latency</span>
              <span className="panel__head-meta">
                {hovered
                  ? hovered.ms !== null
                    ? `${Math.round(hovered.ms)} ms · ${formatTime(hovered.ts)}`
                    : `probe failed · ${formatTime(hovered.ts)}`
                  : `${latencyHistory.length} probes this session`}
              </span>
            </div>
            <div className="panel__body">
              {latencyHistory.length > 1 ? (
                <>
                  <Sparkline samples={latencyHistory} onHover={setHovered} />
                  <dl
                    style={{
                      display: "flex",
                      gap: 28,
                      margin: "10px 0 0",
                      paddingTop: 10,
                      borderTop: "1px solid var(--border-0)",
                    }}
                  >
                    {[
                      ["Min", okSamples.length > 0 ? `${Math.round(okSamples[0])} ms` : "—"],
                      ["Avg", okSamples.length > 0 ? `${Math.round(avg)} ms` : "—"],
                      [
                        "P95",
                        okSamples.length > 0 ? `${Math.round(percentile(okSamples, 95))} ms` : "—",
                      ],
                      [
                        "Max",
                        okSamples.length > 0
                          ? `${Math.round(okSamples[okSamples.length - 1])} ms`
                          : "—",
                      ],
                      ["Failed probes", String(failures)],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <div className="micro-label">{label}</div>
                        <div className="mono" style={{ marginTop: 2, color: "var(--text-0)" }}>
                          {value}
                        </div>
                      </div>
                    ))}
                  </dl>
                </>
              ) : (
                <EmptyState
                  icon={Gauge}
                  title="Collecting samples"
                  text="The engine is probed every 5 seconds while the tab is visible."
                />
              )}
            </div>
          </section>

          <section className="panel panel--wide">
            <div className="panel__head">
              <Network size={14} />
              <span className="panel__title">Request log</span>
              <span className="panel__head-meta">last {Math.min(requestLog.length, 20)} of {requestLog.length}</span>
            </div>
            <div className="panel__body panel__body--flush">
              {requestLog.length === 0 ? (
                <EmptyState
                  icon={Network}
                  title="No requests yet"
                  text="Every call the interface makes to the engine API is logged here with its status and latency."
                />
              ) : (
                <div className="table-frame__scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th style={{ width: 110 }}>Time</th>
                        <th style={{ width: 70 }}>Method</th>
                        <th>Path</th>
                        <th style={{ width: 90 }}>Status</th>
                        <th style={{ width: 100, textAlign: "right" }}>Latency</th>
                      </tr>
                    </thead>
                    <tbody>
                      {requestLog.slice(0, 20).map((r) => (
                        <tr key={r.id}>
                          <td className="mono">{formatTime(r.ts)}</td>
                          <td className="mono">{r.method}</td>
                          <td className="mono">{r.path}</td>
                          <td>
                            <span
                              className="mono"
                              style={{
                                color:
                                  r.status === null
                                    ? "var(--bad)"
                                    : r.status >= 400
                                      ? "var(--bad)"
                                      : "var(--ok)",
                              }}
                            >
                              {r.status === null ? "failed" : r.status}
                            </span>
                          </td>
                          <td className="mono" style={{ textAlign: "right" }}>
                            {Math.round(r.ms)} ms
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
