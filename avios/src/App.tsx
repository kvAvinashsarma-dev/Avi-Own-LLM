import { useEffect } from "react";
import { startTelemetry } from "./lib/metrics";
import { setState, setWorkspace, useApp } from "./lib/store";
import type { WorkspaceId } from "./lib/types";
import { ActivityWorkspace } from "./components/ActivityWorkspace";
import { COMMAND_INPUT_ID, CommandWorkspace } from "./components/CommandWorkspace";
import { FilesWorkspace } from "./components/FilesWorkspace";
import { MemoryWorkspace } from "./components/MemoryWorkspace";
import { NoticesPopover, ToastStack } from "./components/Notifications";
import { SettingsWorkspace } from "./components/SettingsWorkspace";
import { Sidebar, WORKSPACES } from "./components/Sidebar";
import { StatusBar } from "./components/StatusBar";
import { SystemWorkspace } from "./components/SystemWorkspace";
import { Dialog, Kbd } from "./components/ui";

const WORKSPACE_VIEWS: Record<WorkspaceId, () => React.JSX.Element> = {
  command: CommandWorkspace,
  activity: ActivityWorkspace,
  files: FilesWorkspace,
  memory: MemoryWorkspace,
  system: SystemWorkspace,
  settings: SettingsWorkspace,
};

const OVERLAY_SHORTCUTS: { keys: string[]; desc: string }[] = [
  { keys: ["Ctrl", "K"], desc: "Focus the command input" },
  { keys: ["Alt", "1"], desc: "Command workspace" },
  { keys: ["Alt", "2"], desc: "Activity workspace" },
  { keys: ["Alt", "3"], desc: "Files workspace" },
  { keys: ["Alt", "4"], desc: "Memory workspace" },
  { keys: ["Alt", "5"], desc: "System workspace" },
  { keys: ["Alt", "6"], desc: "Settings workspace" },
  { keys: ["Ctrl", "/"], desc: "Toggle this overlay" },
  { keys: ["Up"], desc: "Previous command (in command input)" },
  { keys: ["Esc"], desc: "Close dialogs and overlays" },
];

function focusCommandInput(): void {
  setWorkspace("command");
  requestAnimationFrame(() => {
    document.getElementById(COMMAND_INPUT_ID)?.focus();
  });
}

export default function App() {
  const { workspace, shortcutsOpen } = useApp();

  useEffect(() => startTelemetry(), []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setState({ shortcutsOpen: false, noticesOpen: false });
        return;
      }
      // Alt+1..6 switches workspaces (Ctrl+digit is reserved by the browser).
      if (e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey) {
        const digit = /^Digit([1-9])$/.exec(e.code)?.[1] ?? (/^[1-9]$/.test(e.key) ? e.key : null);
        if (digit) {
          const index = Number(digit) - 1;
          if (index < WORKSPACES.length) {
            e.preventDefault();
            setWorkspace(WORKSPACES[index].id);
          }
        }
        return;
      }
      if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
      if (e.key === "k" || e.key === "K") {
        e.preventDefault();
        focusCommandInput();
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        setState((s) => ({ shortcutsOpen: !s.shortcutsOpen }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const View = WORKSPACE_VIEWS[workspace];

  return (
    <div className="shell">
      <StatusBar />
      <div className="shell__main">
        <Sidebar />
        <main className="shell__content">
          <View />
        </main>
      </div>

      <ToastStack />
      <NoticesPopover />

      {shortcutsOpen && (
        <Dialog title="Keyboard shortcuts" onClose={() => setState({ shortcutsOpen: false })}>
          <div className="shortcut-grid">
            {OVERLAY_SHORTCUTS.map((s) => (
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
        </Dialog>
      )}
    </div>
  );
}
