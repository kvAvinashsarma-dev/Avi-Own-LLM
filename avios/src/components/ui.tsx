import type { ReactNode } from "react";
import { X, type LucideIcon } from "lucide-react";
import type { RunStatus } from "../lib/types";

export function StatusDot({
  tone,
  pulse = false,
}: {
  tone: "ok" | "bad" | "warn" | "idle";
  pulse?: boolean;
}) {
  return <span className={`status-dot status-dot--${tone}${pulse ? " status-dot--pulse" : ""}`} />;
}

export const RUN_STATUS_LABEL: Record<RunStatus, string> = {
  planning: "Planning",
  "awaiting-approval": "Awaiting approval",
  executing: "Executing",
  completed: "Completed",
  failed: "Failed",
  denied: "Denied",
};

export function RunBadge({ status }: { status: RunStatus }) {
  return <span className={`run-badge run-badge--${status}`}>{RUN_STATUS_LABEL[status]}</span>;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <span className="kbd">{children}</span>;
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: LucideIcon;
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <Icon size={20} strokeWidth={1.75} />
      <div className="empty__title">{title}</div>
      {text && <div className="empty__text">{text}</div>}
      {children}
    </div>
  );
}

export function Dialog({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog" role="dialog" aria-label={title}>
        <div className="dialog__head">
          <div className="dialog__title">{title}</div>
          <button className="icon-btn dialog__close" onClick={onClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>
        <div className="dialog__body">{children}</div>
        {footer && <div className="dialog__footer">{footer}</div>}
      </div>
    </div>
  );
}
