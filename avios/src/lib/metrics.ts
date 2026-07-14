import { useEffect, useState } from "react";
import { probeEngine } from "./api";

const PROBE_INTERVAL_MS = 5000;

/** Poll the engine health endpoint while the tab is visible. */
export function startTelemetry(): () => void {
  void probeEngine();
  const timer = setInterval(() => {
    if (document.visibilityState === "visible") void probeEngine();
  }, PROBE_INTERVAL_MS);
  return () => clearInterval(timer);
}

export interface RuntimeSnapshot {
  heapUsed?: number;
  heapLimit?: number;
  storageUsed?: number;
  storageQuota?: number;
  cores?: number;
  online: boolean;
}

interface PerfMemory {
  usedJSHeapSize: number;
  jsHeapSizeLimit: number;
}

async function sampleRuntime(): Promise<RuntimeSnapshot> {
  const snapshot: RuntimeSnapshot = {
    cores: navigator.hardwareConcurrency,
    online: navigator.onLine,
  };
  const mem = (performance as unknown as { memory?: PerfMemory }).memory;
  if (mem) {
    snapshot.heapUsed = mem.usedJSHeapSize;
    snapshot.heapLimit = mem.jsHeapSizeLimit;
  }
  if (navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      snapshot.storageUsed = est.usage;
      snapshot.storageQuota = est.quota;
    } catch {
      // Estimate unavailable; leave fields undefined.
    }
  }
  return snapshot;
}

/** Live browser-runtime metrics, resampled every 5 seconds. */
export function useRuntime(): RuntimeSnapshot {
  const [snapshot, setSnapshot] = useState<RuntimeSnapshot>({ online: navigator.onLine });
  useEffect(() => {
    let cancelled = false;
    const tick = () => {
      void sampleRuntime().then((s) => {
        if (!cancelled) setSnapshot(s);
      });
    };
    tick();
    const timer = setInterval(tick, PROBE_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);
  return snapshot;
}

/** A ticking timestamp for uptime displays and clocks. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
