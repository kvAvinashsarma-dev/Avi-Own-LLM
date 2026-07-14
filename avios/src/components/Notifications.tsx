import { useEffect } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Info,
  X,
  type LucideIcon,
} from "lucide-react";
import { dismissToast, setState, useApp } from "../lib/store";
import type { Notice, NoticeKind } from "../lib/types";
import { relativeTime } from "../lib/format";

const ICONS: Record<NoticeKind, LucideIcon> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
};

function Toast({ notice }: { notice: Notice }) {
  useEffect(() => {
    const ttl = notice.kind === "error" ? 9000 : 5000;
    const timer = setTimeout(() => dismissToast(notice.id), ttl);
    return () => clearTimeout(timer);
  }, [notice.id, notice.kind]);

  const Icon = ICONS[notice.kind];
  return (
    <div className="toast" role="status">
      <span className={`toast__icon toast__icon--${notice.kind}`}>
        <Icon size={15} />
      </span>
      <div className="toast__main">
        <div className="toast__title">{notice.title}</div>
        {notice.body && <div className="toast__body">{notice.body}</div>}
      </div>
      <button className="icon-btn" onClick={() => dismissToast(notice.id)} aria-label="Dismiss">
        <X size={13} />
      </button>
    </div>
  );
}

export function ToastStack() {
  const { toasts } = useApp();
  if (toasts.length === 0) return null;
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <Toast key={t.id} notice={t} />
      ))}
    </div>
  );
}

export function NoticesPopover() {
  const { noticesOpen, noticeLog } = useApp();
  if (!noticesOpen) return null;
  return (
    <>
      <div
        style={{ position: "fixed", inset: 0, zIndex: 65 }}
        onMouseDown={() => setState({ noticesOpen: false })}
      />
      <div className="notices-pop">
        <div className="notices-pop__head">
          <Bell size={13} />
          <span>Notifications</span>
        </div>
        <div className="notices-pop__list">
          {noticeLog.length === 0 ? (
            <div className="notices-pop__empty">No notifications this session.</div>
          ) : (
            noticeLog.map((n) => {
              const Icon = ICONS[n.kind];
              return (
                <div key={n.id} className="notices-pop__item">
                  <span className={`toast__icon toast__icon--${n.kind}`}>
                    <Icon size={14} />
                  </span>
                  <div className="toast__main">
                    <div className="toast__title">{n.title}</div>
                    {n.body && <div className="toast__body">{n.body}</div>}
                  </div>
                  <span className="notices-pop__time">{relativeTime(n.createdAt)}</span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}
