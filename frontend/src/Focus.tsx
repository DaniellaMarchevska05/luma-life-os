import { useEffect, useRef, useState } from "react";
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
type Timer = {
  id: string;
  startedAt: string;
  duration: number;
  remaining: number;
  endsAt: number | null;
  pending: boolean;
};
const KEY = "luma.focus.v1";
function readTimer(): Timer {
  try {
    const value = JSON.parse(
      localStorage.getItem(KEY) ?? "null",
    ) as Timer | null;
    if (
      value &&
      typeof value.id === "string" &&
      Number.isFinite(value.duration) &&
      value.duration > 0 &&
      Number.isFinite(value.remaining) &&
      value.remaining >= 0 &&
      (value.endsAt === null || Number.isFinite(value.endsAt))
    )
      return value;
  } catch {
    /* unavailable or malformed storage */
  }
  return fresh(25);
}
function fresh(minutes: number): Timer {
  return {
    id: crypto.randomUUID(),
    startedAt: new Date().toISOString(),
    duration: minutes,
    remaining: minutes * 60,
    endsAt: null,
    pending: false,
  };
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
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(timer));
    } catch {
      /* timer remains available for this tab */
    }
  }, [timer]);
  useEffect(() => {
    if (!timer.endsAt) return;
    const interval = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(interval);
  }, [timer.endsAt]);
  const remaining = timer.endsAt
    ? Math.max(0, Math.ceil((timer.endsAt - now) / 1000))
    : timer.remaining;
  const completion = useRef(onComplete);
  useEffect(() => {
    completion.current = onComplete;
  }, [onComplete]);
  useEffect(() => {
    if (!timer.endsAt || remaining > 0 || inFlight.current) return;
    inFlight.current = true;
    queueMicrotask(() => {
      setSaving(true);
      setError("");
    });
    const save =
      timer.duration === 5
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
        setTimer({ ...fresh(timer.duration), remaining: 0 });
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
      await completion.current(
        {
          started_at: timer.startedAt,
          duration: timer.duration,
          completed: true,
        },
        timer.id,
      );
      setTimer({ ...fresh(timer.duration), remaining: 0 });
      setSaved(true);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setSaving(false);
      inFlight.current = false;
    }
  }
  function toggle() {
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
            startedAt:
              t.remaining === t.duration * 60 || t.remaining === 0
                ? new Date().toISOString()
                : t.startedAt,
            remaining: t.remaining || t.duration * 60,
            endsAt: Date.now() + (t.remaining || t.duration * 60) * 1000,
          },
    );
  }
  const percent = remaining / (timer.duration * 60);
  const today = sessions.filter(
    (s) =>
      s.completed &&
      new Date(s.started_at).toDateString() === new Date().toDateString(),
  );
  return (
    <section className={`focus-panel ${compact ? "compact" : ""}`}>
      <div className="section-heading">
        <h2>
          <Headphones size={20} /> A moment of focus
        </h2>
        <span className="small-label">JUST FOR YOU</span>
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
            aria-label="Focus time remaining"
          >
            {String(Math.floor(remaining / 60)).padStart(2, "0")}
            <span>:</span>
            {String(remaining % 60).padStart(2, "0")}
          </span>
          <span className="muted">
            {saved
              ? "Beautifully done."
              : timer.endsAt
                ? "One thing at a time."
                : "Make a little room."}
          </span>
        </div>
      </div>
      <div className="focus-controls">
        <button
          className="icon-button"
          aria-label="Reset focus timer"
          disabled={saving || timer.pending}
          onClick={() => {
            setTimer(fresh(timer.duration));
            setSaved(false);
          }}
        >
          <ArrowCounterClockwise size={20} />
        </button>
        <button
          className="button dark"
          onClick={toggle}
          disabled={saving || timer.pending}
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
            : timer.endsAt
              ? timer.duration === 5
                ? "Pause break"
                : "Pause focus"
              : timer.duration === 5
                ? "Start break"
                : "Start focus"}
        </button>
        <select
          aria-label="Focus duration"
          disabled={Boolean(timer.endsAt) || saving || timer.pending}
          value={timer.duration}
          onChange={(e) => {
            setTimer(fresh(Number(e.target.value)));
            setSaved(false);
          }}
        >
          {[5, 15, 25, 45, 60].map((n) => (
            <option value={n} key={n}>
              {n === 5 ? "5 min break" : `${n} min`}
            </option>
          ))}
        </select>
      </div>
      {(error || timer.pending) && (
        <div role="alert" className="error">
          {error || "Your completed session is waiting to be saved."}{" "}
          <button onClick={() => void retry()} disabled={saving}>
            Retry save
          </button>
        </div>
      )}
      {timer.duration === 5 && (
        <p className="small muted">
          A short Pomodoro break. Breaks do not count toward your focus
          sessions.
        </p>
      )}
      <p className="focus-foot">
        {today.length} sessions today <span>·</span>{" "}
        {today.reduce((sum, s) => sum + s.duration, 0)} mindful minutes
      </p>
      {!compact && (
        <div className="extension-card">
          <ShieldCheck size={28} />
          <div>
            <h3>A quieter corner of the internet</h3>
            <p>
              Pair your timer with the Luma Focus extension to block distracting
              websites. In Chrome, open Extensions, turn on Developer mode,
              choose “Load unpacked,” and select the repository’s extension
              folder.
            </p>
            <a
              href="https://github.com/DaniellaMarchevska05/luma-life-os/blob/feat/personal-life-os/extension/README.md"
              target="_blank"
              rel="noreferrer"
            >
              Read extension setup <ArrowSquareOut />
            </a>
            <p className="small muted">
              The extension is optional. This timer works independently and does
              not sync blocking settings.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
