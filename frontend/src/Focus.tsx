import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowSquareOut,
  Play,
  Pause,
  ArrowCounterClockwise,
  Check,
  Headphones,
  ShieldCheck,
} from "@phosphor-icons/react";
import type { FocusSession } from "./types";
type Mode = "focus" | "break";
type Timer = {
  id: string;
  startedAt: string;
  duration: number;
  remaining: number;
  endsAt: number | null;
  pending: boolean;
  mode: Mode;
};
const KEY = "luma.focus.v1";
const SETTINGS_KEY = "luma.focus.settings.v1";
const validMinutes = (value: number) =>
  Number.isInteger(value) && value >= 1 && value <= 240;
function fresh(minutes: number, mode: Mode = "focus"): Timer {
  return {
    id: crypto.randomUUID(),
    startedAt: new Date().toISOString(),
    duration: minutes,
    remaining: minutes * 60,
    endsAt: null,
    pending: false,
    mode,
  };
}
function readTimer(): Timer {
  try {
    const value = JSON.parse(
      localStorage.getItem(KEY) ?? "null",
    ) as Timer | null;
    if (
      value &&
      typeof value.id === "string" &&
      validMinutes(value.duration) &&
      Number.isFinite(value.remaining) &&
      value.remaining >= 0 &&
      (value.endsAt === null || Number.isFinite(value.endsAt))
    ) {
      // Older timers used a five-minute duration to identify a break.
      return {
        ...value,
        mode:
          value.mode === "break" || (!value.mode && value.duration === 5)
            ? "break"
            : "focus",
      };
    }
  } catch {
    /* local timer remains usable without storage */
  }
  return fresh(25);
}
function readSettings(timer: Timer): Record<Mode, string> {
  let settings = { focus: "25", break: "5" };
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null");
    if (
      saved &&
      validMinutes(Number(saved.focus)) &&
      validMinutes(Number(saved.break))
    )
      settings = { focus: String(saved.focus), break: String(saved.break) };
  } catch {
    /* use defaults */
  }
  return { ...settings, [timer.mode]: String(timer.duration) };
}
export default function Focus({
  sessions,
  onComplete,
  compact = false,
}: {
  sessions: FocusSession[];
  onComplete: (data: Omit<FocusSession, "id">, key: string) => Promise<void>;
  compact?: boolean;
}) {
  const [timer, setTimer] = useState(readTimer);
  const [draft, setDraft] = useState(() => readSettings(timer));
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const completion = useRef(onComplete);
  const validationId = useId();
  const focusValid = validMinutes(Number(draft.focus));
  const breakValid = validMinutes(Number(draft.break));
  const durationsValid = focusValid && breakValid;
  const locked = Boolean(timer.endsAt) || saving || timer.pending;
  useEffect(() => {
    completion.current = onComplete;
  }, [onComplete]);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(timer));
    } catch {
      /* unavailable storage */
    }
  }, [timer]);
  useEffect(() => {
    if (!durationsValid) return;
    try {
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({
          focus: Number(draft.focus),
          break: Number(draft.break),
        }),
      );
    } catch {
      /* unavailable storage */
    }
  }, [draft, durationsValid]);
  useEffect(() => {
    if (!timer.endsAt) return;
    const interval = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(interval);
  }, [timer.endsAt]);
  const remaining = timer.endsAt
    ? Math.max(0, Math.ceil((timer.endsAt - now) / 1000))
    : timer.remaining;
  useEffect(() => {
    if (!timer.endsAt || remaining > 0 || inFlight.current) return;
    inFlight.current = true;
    queueMicrotask(() => {
      setSaving(true);
      setError("");
    });
    const save =
      timer.mode === "break"
        ? Promise.resolve()
        : completion.current(
            {
              started_at: timer.startedAt,
              duration: timer.duration,
              completed: true,
            },
            timer.id,
          );
    save
      .then(() => {
        setTimer({ ...fresh(timer.duration, timer.mode), remaining: 0 });
        setSaved(true);
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : "Could not save session.");
        setTimer((t) => ({ ...t, endsAt: null, remaining: 0, pending: true }));
      })
      .finally(() => {
        inFlight.current = false;
        setSaving(false);
      });
  }, [remaining, timer]);
  async function retry() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      if (timer.mode === "focus")
        await completion.current(
          {
            started_at: timer.startedAt,
            duration: timer.duration,
            completed: true,
          },
          timer.id,
        );
      setTimer({ ...fresh(timer.duration, timer.mode), remaining: 0 });
      setSaved(true);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setSaving(false);
      inFlight.current = false;
    }
  }
  function setDuration(mode: Mode, value: string) {
    setDraft((d) => ({ ...d, [mode]: value }));
    const minutes = Number(value);
    if (validMinutes(minutes) && mode === timer.mode) {
      setTimer(fresh(minutes, mode));
      setSaved(false);
    }
  }
  function changeMode(mode: Mode) {
    if (locked || !durationsValid) return;
    setTimer(fresh(Number(draft[mode]), mode));
    setSaved(false);
    setError("");
  }
  function toggle() {
    if (inFlight.current || timer.pending || !durationsValid) return;
    setSaved(false);
    setNow(Date.now());
    setTimer((t) =>
      t.endsAt
        ? {
            ...t,
            remaining: Math.max(0, Math.ceil((t.endsAt - Date.now()) / 1000)),
            endsAt: null,
          }
        : {
            ...t,
            id:
              t.remaining === t.duration * 60 || t.remaining === 0
                ? crypto.randomUUID()
                : t.id,
            startedAt:
              t.remaining === t.duration * 60 || t.remaining === 0
                ? new Date().toISOString()
                : t.startedAt,
            remaining: t.remaining || t.duration * 60,
            endsAt: Date.now() + (t.remaining || t.duration * 60) * 1000,
          },
    );
  }
  const percent = Math.min(1, remaining / (timer.duration * 60));
  const today = sessions.filter(
    (s) =>
      s.completed &&
      new Date(s.started_at).toDateString() === new Date().toDateString(),
  );
  return (
    <section
      className={`focus-panel ${compact ? "compact" : ""}`}
      aria-label="Focus timer"
    >
      <div className="section-heading">
        <h2>
          <Headphones size={20} /> A moment of focus
        </h2>
        <span className="small-label">POMODORO</span>
      </div>
      <div className="focus-mode" role="group" aria-label="Timer mode">
        <button
          aria-pressed={timer.mode === "focus"}
          onClick={() => changeMode("focus")}
          disabled={locked || !durationsValid}
        >
          Focus
        </button>
        <button
          aria-pressed={timer.mode === "break"}
          onClick={() => changeMode("break")}
          disabled={locked || !durationsValid}
        >
          Break
        </button>
      </div>
      <div className="focus-ring">
        <svg viewBox="0 0 220 220" aria-hidden="true">
          <circle cx="110" cy="110" r="98" className="ring-track" />
          <circle
            cx="110"
            cy="110"
            r="98"
            className="ring-progress"
            strokeDasharray={`${percent * 616} 616`}
          />
        </svg>
        <div>
          <span
            className="timer"
            role="timer"
            aria-label={`${timer.mode === "focus" ? "Focus" : "Break"} time remaining`}
          >
            {String(Math.floor(remaining / 60)).padStart(2, "0")}
            <span>:</span>
            {String(remaining % 60).padStart(2, "0")}
          </span>
          <span className="muted" role="status" aria-atomic="true">
            {saved
              ? timer.mode === "break"
                ? "Break finished."
                : "Focus saved."
              : timer.mode === "break"
                ? "A little room to breathe."
                : timer.endsAt
                  ? "One thing at a time."
                  : "Make a little room."}
          </span>
        </div>
      </div>
      <div className="focus-controls">
        <button
          className="icon-button"
          aria-label={`Reset ${timer.mode} timer`}
          disabled={saving || timer.pending}
          onClick={() => {
            setTimer(fresh(timer.duration, timer.mode));
            setSaved(false);
          }}
        >
          <ArrowCounterClockwise size={20} />
        </button>
        <button
          className="button dark"
          onClick={toggle}
          disabled={saving || timer.pending || !durationsValid}
        >
          {timer.endsAt ? (
            <Pause weight="fill" />
          ) : saved ? (
            <Check />
          ) : (
            <Play weight="fill" />
          )}
          {saving
            ? "Saving…"
            : `${timer.endsAt ? "Pause" : "Start"} ${timer.mode}`}
        </button>
      </div>
      <div className="focus-settings">
        <label>
          Focus <span>minutes</span>
          <input
            aria-label="Focus minutes"
            aria-invalid={!focusValid}
            aria-describedby={!focusValid ? validationId : undefined}
            required
            type="number"
            inputMode="numeric"
            min="1"
            max="240"
            step="1"
            value={draft.focus}
            disabled={locked}
            onChange={(e) => setDuration("focus", e.target.value)}
          />
        </label>
        <label>
          Break <span>minutes</span>
          <input
            aria-label="Break minutes"
            aria-invalid={!breakValid}
            aria-describedby={!breakValid ? validationId : undefined}
            required
            type="number"
            inputMode="numeric"
            min="1"
            max="240"
            step="1"
            value={draft.break}
            disabled={locked}
            onChange={(e) => setDuration("break", e.target.value)}
          />
        </label>
      </div>
      {!durationsValid && (
        <p className="error" role="alert" id={validationId}>
          Enter whole minutes from 1 to 240.
        </p>
      )}
      {(error || timer.pending) && (
        <div role="alert" className="error">
          {error || "Your completed session is waiting to be saved."}{" "}
          <button onClick={() => void retry()} disabled={saving}>
            Retry save
          </button>
        </div>
      )}
      {timer.mode === "break" && (
        <p className="break-note">
          Breaks are separate from your focus totals.
        </p>
      )}
      <p className="focus-foot">
        {today.length} sessions today <span>·</span>{" "}
        {today.reduce((sum, s) => sum + s.duration, 0)} mindful minutes
      </p>
      {!compact && (
        <details className="extension-card">
          <summary>
            <ShieldCheck size={20} /> Use the browser companion
          </summary>
          <p>
            Block distracting websites and organize tabs during a separate
            browser focus session.
          </p>
          <a
            href="https://github.com/DaniellaMarchevska05/luma-life-os/blob/feat/personal-life-os/extension/README.md"
            target="_blank"
            rel="noreferrer"
          >
            Set up the Chrome extension <ArrowSquareOut />
          </a>
          <p className="small muted">
            The browser companion has its own timer and journal.
          </p>
        </details>
      )}
    </section>
  );
}
