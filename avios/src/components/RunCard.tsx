import { useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronRight,
  Circle,
  Loader2,
  Minus,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { decideRun } from "../lib/agent";
import { formatDuration, formatTime } from "../lib/format";
import { useNow } from "../lib/metrics";
import type { Run, RunStep } from "../lib/types";
import { RunBadge, StatusDot } from "./ui";

function StepIcon({ status }: { status: RunStep["status"] }) {
  switch (status) {
    case "completed":
      return <Check size={13} strokeWidth={2.5} />;
    case "failed":
      return <X size={13} strokeWidth={2.5} />;
    case "running":
      return <Loader2 size={13} className="spin" />;
    case "skipped":
      return <Minus size={13} />;
    default:
      return <Circle size={7} fill="currentColor" strokeWidth={0} />;
  }
}

function Step({ step, index }: { step: RunStep; index: number }) {
  const duration =
    step.startedAt && step.endedAt ? formatDuration(step.endedAt - step.startedAt) : null;
  return (
    <div className={`step step--${step.status}`}>
      <span className={`step__icon step__icon--${step.status}`}>
        <StepIcon status={step.status} />
      </span>
      <div className="step__main">
        <div className="step__row">
          <span className="step__label">
            {index + 1}. {step.label}
          </span>
          <span className="step__tool">{step.tool}</span>
          <span className="step__time">
            {step.status === "running" ? "running" : step.status === "skipped" ? "skipped" : duration}
          </span>
        </div>
        {step.detail && <div className="step__detail">{step.detail}</div>}
      </div>
    </div>
  );
}

function Elapsed({ from }: { from: number }) {
  const now = useNow(1000);
  return <span>{formatDuration(now - from)}</span>;
}

function ApprovalPanel({ run }: { run: Run }) {
  const approval = run.approval;
  if (!approval) return null;

  if (approval.decidedAt !== undefined) {
    return (
      <div className="approval__decision">
        {approval.approved ? (
          <ShieldCheck size={14} style={{ color: "var(--ok)" }} />
        ) : (
          <ShieldAlert size={14} style={{ color: "var(--text-2)" }} />
        )}
        <span>
          {approval.approved ? "Approved" : "Denied"} by operator at {formatTime(approval.decidedAt)}
        </span>
      </div>
    );
  }

  return (
    <div className={`approval${approval.destructive ? " approval--destructive" : ""}`}>
      <div className="approval__head">
        <ShieldAlert size={15} />
        <span>Approval required</span>
      </div>
      <div style={{ fontSize: "var(--fs-small)", color: "var(--text-1)" }}>{approval.summary}</div>
      <ul className="approval__actions-list">
        {approval.actions.map((a, i) => (
          <li key={i}>{a}</li>
        ))}
      </ul>
      <div className="approval__buttons">
        <button
          className={`btn ${approval.destructive ? "btn--danger" : "btn--primary"}`}
          onClick={() => decideRun(run.id, true)}
        >
          {approval.destructive ? "Approve deletion" : "Approve"}
        </button>
        <button className="btn" onClick={() => decideRun(run.id, false)}>
          Deny
        </button>
      </div>
    </div>
  );
}

function ResultBlock({ run }: { run: Run }) {
  const result = run.result;
  if (!result) return null;

  if (result.type === "text") {
    return (
      <div className="result">
        <div className="result__bar">
          <span>Response</span>
          {run.meta?.tokensPerSec !== undefined && run.meta.tokensPerSec > 0 && (
            <span className="mono" style={{ marginLeft: "auto" }}>
              ~{run.meta.tokens} tokens · {run.meta.tokensPerSec.toFixed(1)} tok/s
            </span>
          )}
        </div>
        <div className="result__text">
          {result.text || (result.streaming ? "" : "(empty response)")}
          {result.streaming && <span className="result__caret" />}
        </div>
      </div>
    );
  }

  if (result.type === "report") {
    return (
      <div className="result">
        <div className="result__summary">{result.summary}</div>
        <table className="report">
          <tbody>
            {result.rows.map((row, i) => (
              <tr key={i}>
                <td>{row.label}</td>
                <td>
                  <span className="report__value">
                    {row.state && (
                      <StatusDot tone={row.state === "ok" ? "ok" : row.state === "warn" ? "warn" : "bad"} />
                    )}
                    {row.value}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (result.type === "memory") {
    return (
      <div className="result">
        <div className="result__bar">
          <span>Memory entry</span>
          <span className="mono" style={{ marginLeft: "auto" }}>
            {result.entry.id}
          </span>
        </div>
        <div className="result__text">{result.entry.fact}</div>
      </div>
    );
  }

  if (result.type === "notice") {
    return (
      <div className="result">
        <div className="result__text">{result.text}</div>
      </div>
    );
  }

  if (result.type === "help") {
    return (
      <div className="result">
        <table className="help-table">
          <tbody>
            {result.commands.map((c) => (
              <tr key={c.command}>
                <td>{c.command}</td>
                <td>{c.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return null;
}

const KIND_LABEL: Record<Run["kind"], string> = {
  conversation: "chat",
  diagnostics: "system",
  "memory-write": "memory",
  "memory-clear": "memory",
  "session-reset": "session",
  help: "session",
};

export function RunCard({ run }: { run: Run }) {
  const [open, setOpen] = useState(true);
  const terminal = run.status === "completed" || run.status === "failed" || run.status === "denied";

  return (
    <article className={`run${open ? " run--open" : ""}`}>
      <div
        className="run__header"
        onClick={() => setOpen(!open)}
        role="button"
        aria-expanded={open}
      >
        <span className="run__chevron">
          <ChevronRight size={14} />
        </span>
        <span className="run__title">{run.title}</span>
        <span className="run__kind">{KIND_LABEL[run.kind]}</span>
        <span className="run__meta">
          <span>
            {terminal && run.endedAt ? (
              formatDuration(run.endedAt - run.createdAt)
            ) : (
              <Elapsed from={run.createdAt} />
            )}
          </span>
          <span>{formatTime(run.createdAt)}</span>
          <RunBadge status={run.status} />
        </span>
      </div>

      {open && (
        <div className="run__body">
          <div className="run__command">
            <span className="run__command-prompt">&gt;</span>
            <span>{run.command}</span>
          </div>

          <div className="steps">
            {run.steps.map((step, i) => (
              <Step key={step.id} step={step} index={i} />
            ))}
          </div>

          <ApprovalPanel run={run} />

          {run.error && run.status === "failed" && (
            <div className="run__error">
              <AlertCircle size={14} />
              <span className="mono">{run.error}</span>
            </div>
          )}

          <ResultBlock run={run} />
        </div>
      )}
    </article>
  );
}
