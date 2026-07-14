import { useEffect, useRef, useState } from "react";
import { ChevronRight, CornerDownLeft, Terminal } from "lucide-react";
import { submitCommand } from "../lib/agent";
import { useApp } from "../lib/store";
import { MonitorPanel } from "./MonitorPanel";
import { RunCard } from "./RunCard";
import { Kbd } from "./ui";

export const COMMAND_INPUT_ID = "avios-command-input";

const SUGGESTIONS = [
  "Who are you?",
  "/diagnose",
  "/remember I prefer concise answers",
  "/help",
];

function CommandBar() {
  const { commandHistory } = useApp();
  const [value, setValue] = useState("");
  const [historyIndex, setHistoryIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = () => {
    const v = value.trim();
    if (!v) return;
    submitCommand(v);
    setValue("");
    setHistoryIndex(-1);
  };

  return (
    <div className="command-bar">
      <div className="command-bar__inner">
        <div className="command-bar__box">
          <span className="command-bar__prompt" aria-hidden>
            <ChevronRight size={15} strokeWidth={2.5} style={{ display: "block" }} />
          </span>
          <input
            id={COMMAND_INPUT_ID}
            ref={inputRef}
            className="command-bar__input"
            placeholder="Ask Avi, or type a command — /help lists commands"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setHistoryIndex(-1);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              } else if (e.key === "ArrowUp") {
                if (commandHistory.length === 0) return;
                e.preventDefault();
                const next = Math.min(historyIndex + 1, commandHistory.length - 1);
                setHistoryIndex(next);
                setValue(commandHistory[next]);
              } else if (e.key === "ArrowDown") {
                if (historyIndex < 0) return;
                e.preventDefault();
                const next = historyIndex - 1;
                setHistoryIndex(next);
                setValue(next < 0 ? "" : commandHistory[next]);
              }
            }}
            spellCheck={false}
            autoComplete="off"
            aria-label="Command input"
          />
          <button
            className={`command-bar__submit${value.trim() ? " command-bar__submit--ready" : ""}`}
            onClick={submit}
            disabled={!value.trim()}
            aria-label="Execute command"
            title="Execute (Enter)"
          >
            <CornerDownLeft size={14} />
          </button>
        </div>
        <div className="command-bar__hints">
          <span className="command-bar__hint">
            <Kbd>Enter</Kbd> execute
          </span>
          <span className="command-bar__hint">
            <Kbd>&uarr;</Kbd> history
          </span>
          <span className="command-bar__hint">
            <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd> focus command
          </span>
        </div>
      </div>
    </div>
  );
}

export function CommandWorkspace() {
  const { runs } = useApp();
  const feedRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  // Follow the feed while the user is near the bottom; don't fight scroll-up.
  useEffect(() => {
    const el = feedRef.current;
    if (el && stickToBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [runs]);

  return (
    <div className="workspace">
      <div className="workspace__header">
        <h1 className="workspace__title">Command</h1>
        <span className="workspace__subtitle">Agent execution console</span>
      </div>
      <div className="workspace__body workspace__body--flush">
        <div className="command-layout">
          <div
            className="command-feed"
            ref={feedRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
            }}
          >
            {runs.length === 0 ? (
              <div className="feed-empty">
                <div className="feed-empty__icon">
                  <Terminal size={18} strokeWidth={1.75} />
                </div>
                <div className="feed-empty__title">No executions this session</div>
                <div className="feed-empty__text">
                  Ask Avi a question or run a system command. Every request is executed as a
                  structured run: plan, actions, approval where required, and a verified result.
                </div>
                <div className="feed-empty__suggestions">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} className="btn" onClick={() => submitCommand(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="command-feed__inner">
                {runs.map((run) => (
                  <RunCard key={run.id} run={run} />
                ))}
              </div>
            )}
          </div>
          <CommandBar />
        </div>
        <MonitorPanel />
      </div>
    </div>
  );
}
