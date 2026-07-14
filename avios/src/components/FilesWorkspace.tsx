import { useState } from "react";
import {
  FileCode,
  FileDown,
  FileText,
  Folder,
  FolderOpen,
  Trash2,
} from "lucide-react";
import { exportTranscript } from "../lib/agent";
import { WORKSPACE_FILES } from "../lib/files";
import { formatBytes, formatDate, formatTime } from "../lib/format";
import { notify, removeOutputFile, useApp } from "../lib/store";
import { Dialog, EmptyState } from "./ui";

interface Selected {
  group: "workspace" | "outputs";
  id: string; // path for workspace files, id for outputs
}

export function FilesWorkspace() {
  const { outputs } = useApp();
  const [selected, setSelected] = useState<Selected>({
    group: "workspace",
    id: WORKSPACE_FILES[0].path,
  });
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const workspaceFile =
    selected.group === "workspace"
      ? WORKSPACE_FILES.find((f) => f.path === selected.id)
      : undefined;
  const outputFile =
    selected.group === "outputs" ? outputs.find((f) => f.id === selected.id) : undefined;

  const content = workspaceFile?.content ?? outputFile?.content;
  const pendingDelete = confirmDelete ? outputs.find((f) => f.id === confirmDelete) : undefined;

  return (
    <div className="workspace">
      <div className="workspace__header">
        <h1 className="workspace__title">Files</h1>
        <span className="workspace__subtitle">Project workspace and session exports</span>
        <div className="workspace__actions">
          <button className="btn" onClick={() => exportTranscript()}>
            <FileDown size={13} />
            Export session transcript
          </button>
        </div>
      </div>
      <div className="workspace__body workspace__body--flush">
        <div className="files-layout">
          <div className="files-tree">
            <div className="files-group">
              <div className="files-group__head">
                <FolderOpen size={13} />
                <span className="micro-label">avi-1.0 (snapshot)</span>
              </div>
              {WORKSPACE_FILES.map((f) => (
                <button
                  key={f.path}
                  className={`file-item${
                    selected.group === "workspace" && selected.id === f.path
                      ? " file-item--active"
                      : ""
                  }`}
                  onClick={() => setSelected({ group: "workspace", id: f.path })}
                  title={f.description}
                >
                  {f.language === "markdown" ? <FileText size={13} /> : <FileCode size={13} />}
                  <span className="file-item__name">{f.name}</span>
                  <span className="file-item__size">{formatBytes(f.content.length)}</span>
                </button>
              ))}
            </div>

            <div className="files-group">
              <div className="files-group__head">
                <Folder size={13} />
                <span className="micro-label">outputs</span>
              </div>
              {outputs.length === 0 ? (
                <div
                  style={{
                    padding: "6px 8px 6px 14px",
                    fontSize: "var(--fs-micro)",
                    color: "var(--text-2)",
                    lineHeight: 1.5,
                  }}
                >
                  Empty. Export a session transcript to create files here.
                </div>
              ) : (
                outputs.map((f) => (
                  <button
                    key={f.id}
                    className={`file-item${
                      selected.group === "outputs" && selected.id === f.id
                        ? " file-item--active"
                        : ""
                    }`}
                    onClick={() => setSelected({ group: "outputs", id: f.id })}
                  >
                    <FileText size={13} />
                    <span className="file-item__name">{f.name}</span>
                    <span className="file-item__size">{formatBytes(f.content.length)}</span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="files-preview">
            {content !== undefined ? (
              <>
                <div className="files-preview__bar">
                  <span className="files-preview__path">
                    {workspaceFile ? workspaceFile.path : `outputs/${outputFile?.name}`}
                  </span>
                  <span className="files-preview__meta">
                    <span>{formatBytes(content.length)}</span>
                    <span>{content.split("\n").length} lines</span>
                    {workspaceFile ? (
                      <span>read-only</span>
                    ) : (
                      outputFile && (
                        <span>
                          {formatDate(outputFile.createdAt)} {formatTime(outputFile.createdAt)}
                        </span>
                      )
                    )}
                    {outputFile && (
                      <button
                        className="icon-btn"
                        title="Delete file"
                        aria-label="Delete file"
                        onClick={() => setConfirmDelete(outputFile.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </span>
                </div>
                <div className="files-preview__content">
                  <pre className="code-view">{content}</pre>
                </div>
              </>
            ) : (
              <EmptyState
                icon={FileText}
                title="No file selected"
                text="Select a file from the tree to preview its contents."
              />
            )}
          </div>
        </div>
      </div>

      {pendingDelete && (
        <Dialog
          title="Delete file"
          onClose={() => setConfirmDelete(null)}
          footer={
            <>
              <button className="btn" onClick={() => setConfirmDelete(null)}>
                Cancel
              </button>
              <button
                className="btn btn--danger"
                onClick={() => {
                  removeOutputFile(pendingDelete.id);
                  setConfirmDelete(null);
                  if (selected.group === "outputs" && selected.id === pendingDelete.id) {
                    setSelected({ group: "workspace", id: WORKSPACE_FILES[0].path });
                  }
                  notify("success", "File deleted", `outputs/${pendingDelete.name}`);
                }}
              >
                Delete
              </button>
            </>
          }
        >
          Permanently delete outputs/{pendingDelete.name}? This cannot be undone.
        </Dialog>
      )}
    </div>
  );
}
