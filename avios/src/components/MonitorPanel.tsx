import { useState } from "react";
import { useApp } from "../lib/store";
import { useNow, useRuntime } from "../lib/metrics";
import { formatBytes, formatTime, formatUptime } from "../lib/format";
import type { LatencySample } from "../lib/types";
import { Sparkline } from "./Sparkline";
import { StatusDot } from "./ui";

export function MonitorPanel() {
  const { engine, latencyHistory, requestLog, runs, settings, bootedAt } = useApp();
  const runtime = useRuntime();
  const [hovered, setHovered] = useState<LatencySample | null>(null);
  useNow(1000); // uptime tick

  const failedRequests = requestLog.filter((r) => r.status === null || r.status >= 400).length;
  const lastThroughput = [...runs]
    .reverse()
    .find((r) => r.meta?.tokensPerSec !== undefined)?.meta?.tokensPerSec;

  const latest = [...latencyHistory].reverse().find((s) => s.ms !== null);
  const shown = hovered ?? latest;

  const heapPct =
    runtime.heapUsed !== undefined && runtime.heapLimit
      ? (runtime.heapUsed / runtime.heapLimit) * 100
      : undefined;

  return (
    <aside className="monitor" aria-label="System monitor">
      <section className="monitor__section">
        <div className="micro-label">Engine</div>
        <dl className="monitor__rows">
          <div className="monitor__row">
            <dt>Status</dt>
            <dd>
              <StatusDot
                tone={
                  engine.status === "connected" ? "ok" : engine.status === "offline" ? "bad" : "idle"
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
          <div className="monitor__row">
            <dt>Model</dt>
            <dd>{engine.model ?? "Avixr-2.0"}</dd>
          </div>
          <div className="monitor__row">
            <dt>Endpoint</dt>
            <dd>{settings.endpoint}</dd>
          </div>
        </dl>
      </section>

      <section className="monitor__section">
        <div className="monitor__chart">
          <div className="monitor__chart-head">
            <span className="micro-label">Engine latency</span>
            <span className="monitor__chart-value">
              {shown && shown.ms !== null
                ? `${Math.round(shown.ms)} ms`
                : engine.status === "offline"
                  ? "offline"
                  : "—"}
            </span>
          </div>
          {latencyHistory.length > 1 ? (
            <Sparkline samples={latencyHistory} onHover={setHovered} />
          ) : (
            <div
              style={{
                height: 48,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "var(--fs-micro)",
                color: "var(--text-2)",
              }}
            >
              Collecting samples
            </div>
          )}
          <div
            style={{
              marginTop: 6,
              fontSize: 10,
              fontFamily: "var(--font-mono)",
              color: "var(--text-2)",
            }}
          >
            {hovered
              ? `sampled ${formatTime(hovered.ts)}`
              : `health probe every 5s · ${latencyHistory.length} samples`}
          </div>
        </div>
      </section>

      <section className="monitor__section">
        <div className="micro-label">Interface runtime</div>
        <dl className="monitor__rows">
          {runtime.heapUsed !== undefined && (
            <div className="monitor__row">
              <dt>JS heap</dt>
              <dd>
                {heapPct !== undefined && heapPct > 80 && <StatusDot tone="warn" />}
                {formatBytes(runtime.heapUsed)}
              </dd>
            </div>
          )}
          {runtime.storageQuota !== undefined && runtime.storageQuota > 0 && (
            <div className="monitor__row">
              <dt>Local storage</dt>
              <dd>{formatBytes(runtime.storageUsed ?? 0)}</dd>
            </div>
          )}
          <div className="monitor__row">
            <dt>CPU threads</dt>
            <dd>{runtime.cores ?? "—"}</dd>
          </div>
          <div className="monitor__row">
            <dt>Network</dt>
            <dd>
              <StatusDot tone={runtime.online ? "ok" : "bad"} />
              {runtime.online ? "Online" : "Offline"}
            </dd>
          </div>
        </dl>
      </section>

      <section className="monitor__section">
        <div className="micro-label">Session</div>
        <dl className="monitor__rows">
          <div className="monitor__row">
            <dt>Uptime</dt>
            <dd>{formatUptime(bootedAt)}</dd>
          </div>
          <div className="monitor__row">
            <dt>Runs</dt>
            <dd>{runs.length}</dd>
          </div>
          <div className="monitor__row">
            <dt>API requests</dt>
            <dd>
              {failedRequests > 0 && <StatusDot tone="warn" />}
              {requestLog.length}
              {failedRequests > 0 ? ` · ${failedRequests} failed` : ""}
            </dd>
          </div>
          {lastThroughput !== undefined && lastThroughput > 0 && (
            <div className="monitor__row">
              <dt>Throughput</dt>
              <dd>{lastThroughput.toFixed(1)} tok/s</dd>
            </div>
          )}
        </dl>
      </section>
    </aside>
  );
}
