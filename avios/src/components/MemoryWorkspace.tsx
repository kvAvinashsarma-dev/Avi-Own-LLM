import { useState } from "react";
import { Database, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { addMemory, notify, removeMemory, useApp } from "../lib/store";
import { formatDate, formatTime } from "../lib/format";
import type { MemoryEntry } from "../lib/types";
import { Dialog, EmptyState } from "./ui";

export function MemoryWorkspace() {
  const { memory } = useApp();
  const [draft, setDraft] = useState("");
  const [pendingWrite, setPendingWrite] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<MemoryEntry | null>(null);

  const requestWrite = () => {
    const fact = draft.trim();
    if (!fact) return;
    setPendingWrite(fact);
  };

  return (
    <div className="workspace">
      <div className="workspace__header">
        <h1 className="workspace__title">Memory</h1>
        <span className="workspace__subtitle">
          {memory.length === 0
            ? "Persistent facts"
            : `${memory.length} fact${memory.length === 1 ? "" : "s"} · the 5 most recent are attached to conversations`}
        </span>
      </div>
      <div className="workspace__body">
        <div style={{ maxWidth: 760 }}>
          <div className="memory-form">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") requestWrite();
              }}
              placeholder="Add a fact for Avi to remember, e.g. I prefer concise answers"
              aria-label="New memory fact"
            />
            <button className="btn btn--primary" onClick={requestWrite} disabled={!draft.trim()}>
              <Plus size={13} />
              Add fact
            </button>
          </div>

          {memory.length === 0 ? (
            <EmptyState
              icon={Database}
              title="Memory is empty"
              text="Facts written here persist across sessions and are attached as context when Avi generates responses. Add one above, or run /remember from the Command workspace."
            />
          ) : (
            <div className="memory-list">
              {memory.map((entry) => (
                <div key={entry.id} className="memory-row">
                  <span className="memory-row__icon">
                    <Database size={14} />
                  </span>
                  <div className="memory-row__main">
                    <div className="memory-row__fact">{entry.fact}</div>
                    <div className="memory-row__meta">
                      <span>
                        {formatDate(entry.createdAt)} {formatTime(entry.createdAt)}
                      </span>
                      <span>via {entry.source === "command" ? "command" : "workspace"}</span>
                      <span>{entry.id}</span>
                    </div>
                  </div>
                  <span className="memory-row__actions">
                    <button
                      className="icon-btn"
                      title="Delete fact"
                      aria-label="Delete fact"
                      onClick={() => setPendingDelete(entry)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {pendingWrite && (
        <Dialog
          title="Write to persistent memory"
          onClose={() => setPendingWrite(null)}
          footer={
            <>
              <button className="btn" onClick={() => setPendingWrite(null)}>
                Deny
              </button>
              <button
                className="btn btn--primary"
                onClick={() => {
                  addMemory(pendingWrite, "workspace");
                  setPendingWrite(null);
                  setDraft("");
                  notify("success", "Memory updated", pendingWrite);
                }}
              >
                Approve
              </button>
            </>
          }
        >
          <div style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 10 }}>
            <ShieldAlert size={15} style={{ color: "var(--warn)", flex: "none", marginTop: 2 }} />
            <span>
              This writes a fact to persistent memory. It will be attached as context to future
              conversations until deleted.
            </span>
          </div>
          <div className="run__command" style={{ marginTop: 4 }}>
            <span>{pendingWrite}</span>
          </div>
        </Dialog>
      )}

      {pendingDelete && (
        <Dialog
          title="Delete memory fact"
          onClose={() => setPendingDelete(null)}
          footer={
            <>
              <button className="btn" onClick={() => setPendingDelete(null)}>
                Cancel
              </button>
              <button
                className="btn btn--danger"
                onClick={() => {
                  removeMemory(pendingDelete.id);
                  setPendingDelete(null);
                  notify("success", "Fact deleted", pendingDelete.fact);
                }}
              >
                Delete
              </button>
            </>
          }
        >
          Permanently delete this fact? Avi will no longer receive it as context.
          <div className="run__command" style={{ marginTop: 10 }}>
            <span>{pendingDelete.fact}</span>
          </div>
        </Dialog>
      )}
    </div>
  );
}
