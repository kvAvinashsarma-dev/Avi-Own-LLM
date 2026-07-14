import {
  Activity,
  Database,
  FolderOpen,
  Gauge,
  Settings,
  Terminal,
  type LucideIcon,
} from "lucide-react";
import { setWorkspace, useApp } from "../lib/store";
import { useNow } from "../lib/metrics";
import { formatUptime } from "../lib/format";
import type { WorkspaceId } from "../lib/types";

export const WORKSPACES: {
  id: WorkspaceId;
  label: string;
  icon: LucideIcon;
  shortcut: string;
}[] = [
  { id: "command", label: "Command", icon: Terminal, shortcut: "1" },
  { id: "activity", label: "Activity", icon: Activity, shortcut: "2" },
  { id: "files", label: "Files", icon: FolderOpen, shortcut: "3" },
  { id: "memory", label: "Memory", icon: Database, shortcut: "4" },
  { id: "system", label: "System", icon: Gauge, shortcut: "5" },
  { id: "settings", label: "Settings", icon: Settings, shortcut: "6" },
];

export function Sidebar() {
  const { workspace, runs, bootedAt } = useApp();
  useNow(30_000); // refresh uptime display

  const active = runs.filter(
    (r) => r.status === "executing" || r.status === "planning" || r.status === "awaiting-approval"
  ).length;

  return (
    <nav className="sidebar" aria-label="Workspaces">
      <div className="sidebar__section">
        <div className="micro-label">Workspaces</div>
      </div>
      <div className="sidebar__nav">
        {WORKSPACES.map(({ id, label, icon: Icon, shortcut }) => (
          <button
            key={id}
            className={`nav-item${workspace === id ? " nav-item--active" : ""}`}
            onClick={() => setWorkspace(id)}
            title={`${label} (Alt+${shortcut})`}
          >
            <span className="nav-item__icon">
              <Icon size={15} strokeWidth={1.9} />
            </span>
            <span className="nav-item__label">{label}</span>
            <span className="nav-item__kbd">Alt {shortcut}</span>
          </button>
        ))}
      </div>

      <div className="sidebar__footer">
        <div className="sidebar__meta">
          <span>Session</span>
          <span className="mono">{formatUptime(bootedAt)}</span>
        </div>
        <div className="sidebar__meta">
          <span>Active runs</span>
          <span className="mono">{active}</span>
        </div>
        <div className="sidebar__meta">
          <span>Operator</span>
          <span className="mono">avinash</span>
        </div>
      </div>
    </nav>
  );
}
