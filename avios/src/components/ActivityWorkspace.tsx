import { useState } from "react";
import { History, Trash2 } from "lucide-react";
import { clearActivity, notify, useApp } from "../lib/store";
import { formatDuration, formatTime, formatDate } from "../lib/format";
import { Dialog, EmptyState, RunBadge } from "./ui";

const KIND_LABEL: Record<string, string> = {
  conversation: "Conversation",
  diagnostics: "Diagnostics",
  "memory-write": "Memory write",
  "memory-clear": "Memory delete",
  "session-reset": "Session reset",
  help: "Help",
};

export function ActivityWorkspace() {
  const { activity } = useApp();
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div className="workspace">
      <div className="workspace__header">
        <h1 className="workspace__title">Activity</h1>
        <span className="workspace__subtitle">
          {activity.length === 0
            ? "Execution history"
            : `${activity.length} recorded execution${activity.length === 1 ? "" : "s"}`}
        </span>
        <div className="workspace__actions">
          {activity.length > 0 && (
            <button className="btn" onClick={() => setConfirmClear(true)}>
              <Trash2 size={13} />
              Clear history
            </button>
          )}
        </div>
      </div>
      <div className="workspace__body">
        {activity.length === 0 ? (
          <EmptyState
            icon={History}
            title="No activity recorded"
            text="Every command executed in the Command workspace is recorded here, including its status and duration. History persists across sessions."
          />
        ) : (
          <div className="table-frame">
            <div className="table-frame__scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: 130 }}>Time</th>
                    <th>Command</th>
                    <th style={{ width: 130 }}>Type</th>
                    <th style={{ width: 140 }}>Status</th>
                    <th style={{ width: 90, textAlign: "right" }}>Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {activity.map((entry) => (
                    <tr key={entry.id}>
                      <td className="mono">
                        {formatDate(entry.ts)} {formatTime(entry.ts)}
                      </td>
                      <td
                        style={{
                          color: "var(--text-0)",
                          maxWidth: 420,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={entry.command}
                      >
                        {entry.command}
                      </td>
                      <td>{KIND_LABEL[entry.kind] ?? entry.kind}</td>
                      <td>
                        <RunBadge status={entry.status} />
                      </td>
                      <td className="mono" style={{ textAlign: "right" }}>
                        {formatDuration(entry.durationMs)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {confirmClear && (
        <Dialog
          title="Clear activity history"
          onClose={() => setConfirmClear(false)}
          footer={
            <>
              <button className="btn" onClick={() => setConfirmClear(false)}>
                Cancel
              </button>
              <button
                className="btn btn--danger"
                onClick={() => {
                  clearActivity();
                  setConfirmClear(false);
                  notify("success", "Activity cleared", "The execution history was removed.");
                }}
              >
                Clear history
              </button>
            </>
          }
        >
          This permanently removes {activity.length} recorded execution
          {activity.length === 1 ? "" : "s"} from local storage. The current session feed is not
          affected.
        </Dialog>
      )}
    </div>
  );
}
