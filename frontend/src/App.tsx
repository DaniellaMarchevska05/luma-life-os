import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Asterisk,
  BookOpen,
  CalendarBlank,
  CaretLeft,
  CaretRight,
  Check,
  CheckCircle,
  Circle,
  CloudSun,
  DotsThree,
  Flower,
  GearSix,
  Heart,
  House,
  List,
  Moon,
  Plus,
  ShoppingBag,
  Sparkle,
  SquaresFour,
  StarFour,
  Target,
  X,
  SignOut,
  PlugsConnected,
  MagnifyingGlass,
  ArrowClockwise,
  Leaf,
} from "@phosphor-icons/react";
import { api, ApiError, localDate, timeLabel } from "./api";
import type {
  AppState,
  Collection,
  Collections,
  Item,
  Weather,
  Integration,
  Task,
  Book,
  Measurement,
  Sticker,
} from "./types";
import { resolveColor } from "./colors";
import { currentStreak } from "./insights";
import { clearChatSession } from "./chatSession";
import { nextNotePosition } from "./boardLayout";
import { measureNotes } from "./measureNotes";
import Editor from "./Editor";
import BookCover from "./BookCover";
import WishlistView from "./WishlistView";
import type { EditorRequest } from "./Editor";
import Focus from "./Focus";
import Chat from "./Chat";
import Board from "./Board";
type View =
  | "overview"
  | "planner"
  | "focus"
  | "books"
  | "wellness"
  | "habits"
  | "board"
  | "shopping"
  | "assistant"
  | "settings";
const nav: { id: View; label: string; icon: typeof House; group?: boolean }[] =
  [
    { id: "overview", label: "My day", icon: House },
    { id: "planner", label: "Calendar & tasks", icon: CalendarBlank },
    { id: "focus", label: "Focus time", icon: Target },
    { id: "books", label: "My bookshelf", icon: BookOpen, group: true },
    { id: "wellness", label: "Movement & body", icon: Heart },
    { id: "habits", label: "Little rituals", icon: Flower },
    { id: "board", label: "Thought board", icon: SquaresFour },
    { id: "shopping", label: "My wishlist", icon: ShoppingBag },
    { id: "assistant", label: "Ask Luma", icon: Sparkle, group: true },
  ];
const pageCopy: Record<View, [string, string]> = {
  overview: [
    "Your day, at your pace.",
    "A little structure. A little space. All yours.",
  ],
  planner: [
    "Room for what matters.",
    "Your plans and small steps, together in one place.",
  ],
  focus: [
    "One thing, beautifully.",
    "Close a few tabs. Come back to yourself.",
  ],
  books: [
    "Between the pages.",
    "Stories, ideas, and worlds worth getting lost in.",
  ],
  wellness: [
    "Feel good in your rhythm.",
    "Notice your progress. Celebrate showing up.",
  ],
  habits: [
    "Small rituals. Real change.",
    "A gentler kind of consistency, one day at a time.",
  ],
  board: [
    "A place for your thoughts.",
    "Loose ideas, lovely reminders, and things to come back to.",
  ],
  shopping: [
    "Things worth waiting for.",
    "Thoughtful finds for a life that feels like you.",
  ],
  assistant: [
    "A little help from Luma.",
    "Think out loud. We’ll find the next small step.",
  ],
  settings: [
    "Make yourself at home.",
    "Your preferences, connections, and personal details.",
  ],
};
function Empty({
  children,
  action,
  label = "Add your first item",
}: {
  children: ReactNode;
  action?: () => void;
  label?: string;
}) {
  return (
    <div className="empty">
      <Leaf size={28} />
      <p>{children}</p>
      {action && (
        <button className="button secondary" onClick={action}>
          <Plus size={16} />
          {label}
        </button>
      )}
    </div>
  );
}
function Progress({ value, color }: { value: number; color?: string }) {
  return (
    <div className="progress-track">
      <span
        style={{
          width: `${Math.min(100, Math.max(0, value))}%`,
          background: color,
        }}
      />
    </div>
  );
}
function SectionTitle({
  title,
  icon,
  action,
  label = "View all",
}: {
  title: string;
  icon?: ReactNode;
  action?: () => void;
  label?: string;
}) {
  return (
    <div className="section-heading">
      <h2>
        {icon}
        {title}
      </h2>
      {action && (
        <button className="text-button" onClick={action}>
          {label}
          <ArrowUpRight size={16} />
        </button>
      )}
    </div>
  );
}
function MeasurementChart({ data }: { data: Measurement[] }) {
  const ordered = [...data].sort((a, b) => a.date.localeCompare(b.date));
  if (!ordered.length)
    return (
      <Empty>Log your first measurement to see your story over time.</Empty>
    );
  const values = ordered.flatMap((m) => [m.waist, m.hips, m.glutes]);
  const min = Math.min(...values) - 4;
  const range = Math.max(...values) - min + 4;
  const lines = [
    ["waist", "#798d70"],
    ["hips", "#c6aa75"],
    ["glutes", "#a395b5"],
  ] as const;
  return (
    <div className="measurement-chart">
      <div className="chart-legend">
        {lines.map(([key, color]) => (
          <span key={key}>
            <i style={{ background: color }} />
            {key}
          </span>
        ))}
      </div>
      <svg
        viewBox="0 0 540 165"
        role="img"
        aria-label={`Body measurements over ${ordered.length} entries in centimeters`}
      >
        <title>Waist, hips, and glutes measurements</title>
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <line
              x1="36"
              x2="530"
              y1={16 + i * 40}
              y2={16 + i * 40}
              stroke="#e8e7df"
              strokeDasharray="3 5"
            />
            <text x="0" y={20 + i * 40} fill="#83867b" fontSize="11">
              {Math.round(min + range * (1 - i / 3))}
            </text>
          </g>
        ))}
        {lines.map(([key, color]) => (
          <g key={key}>
            <polyline
              fill="none"
              stroke={color}
              strokeWidth="2.5"
              strokeLinejoin="round"
              points={ordered
                .map(
                  (m, i) =>
                    `${36 + i * (494 / Math.max(ordered.length - 1, 1))},${16 + (1 - (m[key] - min) / range) * 120}`,
                )
                .join(" ")}
            />
            {ordered.map((m, i) => (
              <circle
                key={m.id}
                cx={36 + i * (494 / Math.max(ordered.length - 1, 1))}
                cy={16 + (1 - (m[key] - min) / range) * 120}
                r="3"
                fill={color}
              />
            ))}
          </g>
        ))}
      </svg>
      <div className="chart-dates">
        <span>{ordered[0].date}</span>
        <span>{ordered[ordered.length - 1].date}</span>
      </div>
    </div>
  );
}
export default function App() {
  const [state, setState] = useState<AppState>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [unauthorized, setUnauthorized] = useState(false);
  const [demo, setDemo] = useState(false);
  const [weather, setWeather] = useState<Weather>();
  const [view, setView] = useState<View>("overview");
  const [mobile, setMobile] = useState(false);
  const [editor, setEditor] = useState<EditorRequest>();
  const [toast, setToast] = useState("");
  const [pending, setPending] = useState<string[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [taskFilter, setTaskFilter] = useState("all");
  const [measurementMonth, setMeasurementMonth] = useState(
    localDate().slice(0, 7),
  );
  const [selectedDate, setSelectedDate] = useState(localDate());
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [extraError, setExtraError] = useState("");
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const noteCreateRequest = useRef<{
    key: string;
    input: string;
    payload: Record<string, unknown>;
  } | null>(null);
  const authGeneration = useRef(0);
  const authActive = useRef(true);
  useEffect(() => {
    const expire = () => {
      authGeneration.current++;
      authActive.current = false;
      setPending([]);
      noteCreateRequest.current = null;
      clearChatSession();
      setUnauthorized(true);
      setState(undefined);
      setEditor(undefined);
      setChatOpen(false);
      setWeather(undefined);
    };
    window.addEventListener("luma:unauthorized", expire);
    return () => window.removeEventListener("luma:unauthorized", expire);
  }, []);
  const refresh = useCallback(async () => {
    const generation = authGeneration.current;
    try {
      const data = await api<AppState>("/state");
      if (generation !== authGeneration.current || !authActive.current) return;
      setState(data);
      setUnauthorized(false);
      setError("");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setUnauthorized(true);
        setState(undefined);
      } else
        setError(e instanceof Error ? e.message : "Could not load your space.");
      throw e;
    }
  }, []);
  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      Promise.resolve().then(refresh),
      api<{ authenticated: boolean; demo_mode: boolean }>("/auth/status").then(
        (s) => {
          if (!cancelled) setDemo(s.demo_mode);
        },
      ),
    ]).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [refresh]);
  const city = state?.profile.city;
  useEffect(() => {
    if (!city || unauthorized) return;
    let active = true;
    api<Weather>("/weather")
      .then((value) => {
        if (active) setWeather(value);
      })
      .catch(() => {
        if (active) setWeather(undefined);
      });
    return () => {
      active = false;
    };
  }, [city, unauthorized]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (!state || view !== "settings") return;
    let active = true;
    api<Integration[]>("/integrations")
      .then((data) => {
        if (active) {
          setIntegrations(data);
          setExtraError("");
        }
      })
      .catch((cause) => {
        if (active) setExtraError(cause.message);
      });
    return () => {
      active = false;
    };
  }, [view, state]);
  function navigate(next: View) {
    setView(next);
    setChatOpen(false);
    setMobile(false);
    setSearch("");
    setExtraError("");
    document.getElementById("main-content")?.focus();
  }
  async function update<K extends Collection>(
    collection: K,
    id: string,
    data: Partial<Collections[K]>,
  ) {
    const generation = authGeneration.current;
    const currentSession = () =>
      generation === authGeneration.current && authActive.current;
    if (!currentSession())
      throw new Error("Your session changed. Sign in before making changes.");
    setPending((p) => [...p, id]);
    try {
      const updated = await api<Collections[K]>(
        `/${collection}/${id}`,
        "PATCH",
        data,
      );
      if (!currentSession())
        throw new Error(
          "Your session changed. Reload your workspace before making changes.",
        );
      setState((s) =>
        s
          ? {
              ...s,
              [collection]: s[collection].map((item) =>
                item.id === id ? updated : item,
              ),
            }
          : s,
      );
    } catch (cause) {
      if (currentSession())
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not save your change.",
        );
      throw cause;
    } finally {
      if (currentSession())
        setPending((items) => items.filter((item) => item !== id));
    }
  }
  async function save(data: Record<string, unknown>, key: string) {
    if (!editor) return;
    const generation = authGeneration.current;
    const ensureCurrentSession = () => {
      if (generation !== authGeneration.current || !authActive.current) {
        throw new Error(
          "Your session changed. Reopen the editor after signing in.",
        );
      }
    };
    ensureCurrentSession();
    const id = editor.item && "id" in editor.item ? editor.item.id : undefined;
    const path =
      editor.collection === "profile"
        ? "/profile"
        : `/${editor.collection}${id ? `/${id}` : ""}`;
    let payload = data;
    if (editor.collection === "stickers" && !id) {
      const input = JSON.stringify(data);
      if (
        noteCreateRequest.current?.key === key &&
        noteCreateRequest.current.input === input
      ) {
        payload = noteCreateRequest.current.payload;
      } else {
        const existing = (await api<AppState>("/state")).stickers;
        ensureCurrentSession();
        const candidate = {
          ...data,
          id: "luma-candidate",
        } as unknown as Sticker;
        const canvas = document.querySelector<HTMLElement>(
          ".board-section:not(.compact) .sticky-board",
        );
        const measured = await measureNotes([...existing, candidate]);
        ensureCurrentSession();
        const position = nextNotePosition(
          existing.map((note) => ({ ...note, ...measured.get(note.id)! })),
          { ...measured.get(candidate.id)!, rotation: candidate.rotation },
          canvas?.clientWidth ?? 800,
        );
        payload = { ...data, ...position };
        noteCreateRequest.current = { key, input, payload };
      }
    }
    ensureCurrentSession();
    await api(
      path,
      editor.collection === "profile" || id ? "PATCH" : "POST",
      payload,
      key,
    );
    ensureCurrentSession();
    await refresh().catch(() => {
      ensureCurrentSession();
      setError(
        "Saved successfully, but your workspace could not refresh. Use Retry to reload it.",
      );
    });
    ensureCurrentSession();
    setToast(
      id || editor.collection === "profile"
        ? "Changes saved."
        : "A little intention, added.",
    );
  }
  async function remove() {
    if (!editor?.item || !("id" in editor.item)) return;
    await api(`/${editor.collection}/${editor.item.id}`, "DELETE");
    await refresh().catch(() =>
      setError(
        "Deleted successfully, but your workspace could not refresh. Use Retry to reload it.",
      ),
    );
    setToast("Item deleted.");
  }
  async function checkin(id: string, date = localDate()) {
    setPending((p) => [...p, id]);
    try {
      const habit = await api<Collections["habits"]>(
        `/habits/${id}/checkin`,
        "POST",
        { date },
      );
      setState((s) =>
        s
          ? { ...s, habits: s.habits.map((h) => (h.id === id ? habit : h)) }
          : s,
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not update your ritual.",
      );
    } finally {
      setPending((p) => p.filter((x) => x !== id));
    }
  }
  function edit(collection: Collection, item?: Item) {
    setEditor({ collection, item });
  }
  const today = localDate();
  const date = new Date();
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + i);
    return localDate(d);
  });
  const weeklyWorkoutCount =
    state?.workouts.filter(
      (workout) => days.includes(workout.date) && workout.date <= today,
    ).length ?? 0;
  const weeklyWorkoutGoal = state?.profile.weekly_workout_goal ?? 3;
  async function completeFocus(
    data: Omit<Collections["focus_sessions"], "id">,
    key: string,
  ) {
    const generation = authGeneration.current;
    const currentSession = () =>
      generation === authGeneration.current && authActive.current;
    if (!currentSession())
      throw new Error("Sign in to save your completed focus session.");
    const item = await api<Collections["focus_sessions"]>(
      "/focus_sessions",
      "POST",
      data,
      key,
    );
    if (!currentSession())
      throw new Error(
        "Your session changed. Sign in and retry saving your focus session.",
      );
    setState((state) =>
      state
        ? {
            ...state,
            focus_sessions: [
              ...state.focus_sessions.filter(
                (session) => session.id !== item.id,
              ),
              item,
            ],
          }
        : state,
    );
  }
  function taskRow(task: Task) {
    return (
      <div
        className={`task-row ${task.completed ? "completed" : ""}`}
        key={task.id}
      >
        <button
          className="task-check"
          aria-label={`${task.completed ? "Reopen" : "Complete"} task ${task.title}`}
          disabled={pending.includes(task.id)}
          onClick={() =>
            void update("tasks", task.id, { completed: !task.completed }).catch(
              () => {},
            )
          }
        >
          {task.completed ? (
            <CheckCircle size={22} weight="fill" />
          ) : (
            <Circle size={22} />
          )}
        </button>
        <button className="task-title" onClick={() => edit("tasks", task)}>
          <span>{task.title}</span>
          <small>
            {task.category}
            {task.due_date && task.due_date !== today
              ? ` · ${task.due_date}`
              : ""}
          </small>
        </button>
        <span
          className={`priority-dot ${task.priority}`}
          title={`${task.priority} priority`}
        />
        <button
          className="icon-button row-edit"
          aria-label={`Edit task ${task.title}`}
          onClick={() => edit("tasks", task)}
        >
          <DotsThree size={22} />
        </button>
      </div>
    );
  }
  function bookCard(book: Book, small = false) {
    return (
      <button
        className={`book-card ${small ? "small-book" : ""}`}
        key={book.id}
        onClick={() => edit("books", book)}
        aria-label={`Edit book ${book.title}`}
      >
        <BookCover book={book} />
        <div className="book-detail">
          <h3>{book.title}</h3>
          <p>{book.author}</p>
          <Progress value={(book.pages / book.total_pages) * 100} />
          <span>
            {book.pages} of {book.total_pages} pages{" "}
            <b>{Math.round((book.pages / book.total_pages) * 100)}%</b>
          </span>
        </div>
      </button>
    );
  }
  const addForView: Partial<Record<View, Collection>> = {
    planner: "tasks",
    books: "books",
    wellness: "workouts",
    habits: "habits",
    board: "stickers",
    shopping: "wishlist",
  };
  if (unauthorized)
    return (
      <div className="login-page">
        <div className="login-art">
          <Asterisk size={100} />
          <h1>
            A little more
            <br />
            room for you.
          </h1>
          <p>Your plans, your rituals, your own rhythm.</p>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setLoginBusy(true);
            setError("");
            try {
              await api("/auth/login", "POST", { password });
              authActive.current = true;
              await refresh();
              const status = await api<{ demo_mode: boolean }>("/auth/status");
              setDemo(status.demo_mode);
              setPassword("");
            } catch (e) {
              setError(e instanceof Error ? e.message : "Could not sign in.");
            } finally {
              setLoginBusy(false);
              setLoading(false);
            }
          }}
        >
          <span className="brand">
            <span className="brand-wordmark">luma</span>
            <sup className="brand-registration" aria-hidden="true">
              ®
            </sup>
          </span>
          <h2>Welcome to your space.</h2>
          <p className="muted">Enter your password to settle in.</p>
          <label>
            Password
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoFocus
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="button dark" disabled={loginBusy}>
            {loginBusy ? "Opening your space…" : "Come on in"}
            <ArrowRight />
          </button>
        </form>
      </div>
    );
  return (
    <div className="app">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      {mobile && (
        <button
          className="sidebar-scrim"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={`sidebar ${mobile ? "open" : ""}`}>
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            navigate("overview");
          }}
        >
          <span className="brand-wordmark">luma</span>
          <sup className="brand-registration" aria-hidden="true">
            ®
          </sup>
        </a>
        <p className="sidebar-tagline">YOUR PERSONAL UNIVERSE</p>
        <div className="workspace-label">YOUR PERSONAL SPACE</div>
        <nav aria-label="Main navigation">
          {nav.map((item) => (
            <button
              className={`nav-item ${item.id === view ? "active" : ""} ${item.group ? "nav-group" : ""}`}
              key={item.id}
              aria-current={item.id === view ? "page" : undefined}
              onClick={() => navigate(item.id)}
            >
              <item.icon
                size={21}
                weight={view === item.id ? "fill" : "regular"}
              />
              {item.label}
              {item.id === "assistant" && <span className="nav-ai">AI</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <div className="sidebar-stars" aria-hidden="true">
              <StarFour size={12} weight="fill" />
              <StarFour size={20} weight="thin" />
              <StarFour size={12} weight="fill" />
            </div>
            <p>
              There is a whole universe
              <br />
              <strong>waiting to bloom in you.</strong>
            </p>
            <span>A LITTLE NOTE TO YOURSELF</span>
          </div>
          <button
            className={`nav-item ${view === "settings" ? "active" : ""}`}
            onClick={() => navigate("settings")}
          >
            <GearSix size={21} />
            Settings
          </button>
          <button
            className="profile-button"
            onClick={() => navigate("settings")}
          >
            <span className="avatar">
              {state?.profile.name.charAt(0) ?? "D"}
            </span>
            <span>
              <strong>{state?.profile.name ?? "Your space"}</strong>
              <small>{demo ? "Demo workspace" : "Personal workspace"}</small>
            </span>
            <CaretRight size={16} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-button mobile-menu"
              aria-label="Open navigation"
              onClick={() => setMobile(true)}
            >
              <List size={24} />
            </button>
            <span>My personal space</span>
            <CaretRight size={12} />
            <strong>
              {nav.find((n) => n.id === view)?.label ?? "Settings"}
            </strong>
          </div>
          <div className="topbar-actions">
            {demo && <span className="demo-badge">Demo space</span>}
            <span className="today-date">
              {date.toLocaleDateString("en-GB", {
                weekday: "short",
                day: "numeric",
                month: "short",
              })}
            </span>
            <button
              className="icon-button"
              aria-label="Open Luma assistant"
              onClick={() => setChatOpen(true)}
            >
              <Sparkle size={21} />
            </button>
            <button
              className="avatar small-avatar"
              aria-label="Open profile settings"
              onClick={() => navigate("settings")}
            >
              {state?.profile.name.charAt(0) ?? "D"}
            </button>
          </div>
        </header>
        <main
          id="main-content"
          className={`content-view content-view--${view}`}
          tabIndex={-1}
        >
          {loading ? (
            <div
              className="loading"
              role="status"
              aria-label="Loading your personal space"
            >
              <div className="skeleton skeleton-title" />
              <div className="skeleton-grid">
                {[1, 2, 3, 4].map((n) => (
                  <div className="skeleton" key={n} />
                ))}
              </div>
              <p>Making a little room for your day…</p>
            </div>
          ) : !state ? (
            <div className="connection-empty">
              <CloudSun size={56} />
              <h1>Your space is waiting.</h1>
              <p className="error" role="alert">
                {error || "Could not load your personal space."}
              </p>
              <button
                className="button dark"
                onClick={() => {
                  setLoading(true);
                  void refresh()
                    .catch(() => {})
                    .finally(() => setLoading(false));
                }}
              >
                <ArrowClockwise />
                Try again
              </button>
            </div>
          ) : (
            <>
              {view === "overview" ? (
                <section
                  className="editorial-hero editorial-hero-tight"
                  aria-labelledby="editorial-welcome"
                >
                  <div className="editorial-copy">
                    <span className="eyebrow">{`${date.getHours() < 12 ? "GOOD MORNING" : date.getHours() < 18 ? "GOOD AFTERNOON" : "GOOD EVENING"}, ${state.profile.name.toUpperCase()}`}</span>
                    <h1
                      id="editorial-welcome"
                      className="hero-title"
                      aria-label="Your life, in bloom."
                    >
                      <span className="hero-title-line">Your life,</span>{" "}
                      <span className="hero-title-script">in bloom.</span>
                    </h1>
                    <p className="hero-subtitle">
                      A space for everything you’re becoming.
                    </p>
                  </div>
                  <div className="editorial-art editorial-art-close">
                    <img
                      src="/art/heart-ribbon.png"
                      alt=""
                      aria-hidden="true"
                      fetchPriority="high"
                    />
                    <span className="hero-edition">
                      VOL. 01 / THE EVERYDAY EDIT
                    </span>
                  </div>
                  <div className="weather editorial-weather">
                    <div className="weather-stat">
                      <CloudSun size={30} weight="thin" />
                      <strong>
                        {weather?.temperature != null
                          ? `${Math.round(weather.temperature)}°`
                          : "—°"}
                      </strong>
                      <span>{weather?.condition ?? "Weather unavailable"}</span>
                    </div>
                    <div className="weather-location">
                      <span>{weather?.city ?? state.profile.city}</span>
                      {weather?.source === "demo" && (
                        <small>Sample weather</small>
                      )}
                    </div>
                    <a
                      className="weather-source"
                      href="https://open-meteo.com/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Weather by Open-Meteo
                    </a>
                  </div>
                </section>
              ) : (
                <div className={`page-heading page-heading--${view}`}>
                  <div>
                    <span className="eyebrow">YOUR PERSONAL UNIVERSE</span>
                    <h1>{pageCopy[view][0]}</h1>
                    <p>{pageCopy[view][1]}</p>
                  </div>
                  {addForView[view] && (
                    <button
                      className="button dark"
                      onClick={() => edit(addForView[view]!)}
                    >
                      <Plus size={18} />
                      Add{" "}
                      {view === "books"
                        ? "book"
                        : view === "habits"
                          ? "ritual"
                          : view === "board"
                            ? "note"
                            : view === "shopping"
                              ? "wish"
                              : view === "wellness"
                                ? "workout"
                                : "task"}
                    </button>
                  )}
                </div>
              )}
              {error && (
                <div className="error global-error" role="alert">
                  <span>{error}</span>
                  <button
                    className="text-button"
                    onClick={() => void refresh().catch(() => {})}
                  >
                    Retry
                  </button>
                  <button
                    className="icon-button"
                    aria-label="Dismiss error"
                    onClick={() => setError("")}
                  >
                    <X size={18} />
                  </button>
                </div>
              )}
              {view === "overview" && (
                <>
                  <section
                    className="daily-ribbon"
                    aria-label="Today at a glance"
                  >
                    <div className="daily-date">
                      <span className="daily-weekday">
                        {date.toLocaleDateString("en-GB", { weekday: "long" })}
                      </span>
                      <time dateTime={today}>
                        {date.toLocaleDateString("en-GB", {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}
                      </time>
                    </div>
                    <dl className="daily-metrics">
                      <div className="daily-metric">
                        <dt>Tasks left</dt>
                        <dd>
                          {state.tasks.filter((task) => !task.completed).length}
                        </dd>
                      </div>
                      <div className="daily-metric">
                        <dt>Rituals today</dt>
                        <dd>
                          {
                            state.habits.filter((habit) =>
                              habit.days.includes(today),
                            ).length
                          }
                          <span className="metric-total">
                            {" "}
                            / {state.habits.length}
                          </span>
                        </dd>
                      </div>
                      <div className="daily-metric">
                        <dt>Reading pages</dt>
                        <dd>
                          {state.books
                            .reduce((pages, book) => pages + book.pages, 0)
                            .toLocaleString("en-GB")}
                        </dd>
                      </div>
                    </dl>
                  </section>
                  <div className="day-banner intention-banner">
                    <span className="banner-icon">
                      <Sparkle size={23} />
                    </span>
                    <div>
                      <strong>
                        A good day starts with a little intention.
                      </strong>
                      <span>
                        You have{" "}
                        {
                          state.tasks.filter(
                            (t) =>
                              !t.completed &&
                              (!t.due_date || t.due_date === today),
                          ).length
                        }{" "}
                        things on your list. Let’s make space for what matters.
                      </span>
                    </div>
                    <button onClick={() => setChatOpen(true)}>
                      Plan with Luma
                      <ArrowRight size={18} />
                    </button>
                  </div>
                  <div className="dashboard-grid dashboard-workspace">
                    <div className="dashboard-main">
                      <section className="card today-card">
                        <SectionTitle
                          title="Today’s little plan"
                          icon={<CalendarBlank size={20} />}
                          action={() => navigate("planner")}
                        />
                        <div className="week-strip">
                          {days.map((day) => (
                            <button
                              key={day}
                              className={day === selectedDate ? "selected" : ""}
                              onClick={() => setSelectedDate(day)}
                            >
                              <span>
                                {new Date(`${day}T12:00:00`)
                                  .toLocaleDateString("en", {
                                    weekday: "short",
                                  })
                                  .slice(0, 1)}
                              </span>
                              <strong>{Number(day.slice(-2))}</strong>
                              <i
                                className={
                                  state.events.some(
                                    (e) => localDate(new Date(e.start)) === day,
                                  )
                                    ? "has-events"
                                    : ""
                                }
                              />
                            </button>
                          ))}
                        </div>
                        <div className="schedule-list">
                          {state.events
                            .filter(
                              (e) =>
                                localDate(new Date(e.start)) === selectedDate,
                            )
                            .sort(
                              (a, b) =>
                                Date.parse(a.start) - Date.parse(b.start),
                            )
                            .slice(0, 3)
                            .map((event) => (
                              <button
                                className="schedule-event"
                                key={event.id}
                                onClick={() => edit("events", event)}
                              >
                                <span className="event-time">
                                  {timeLabel(event.start)}
                                </span>
                                <i
                                  style={{
                                    background: resolveColor(event.color),
                                  }}
                                />
                                <span>
                                  <strong>{event.title}</strong>
                                  <small>
                                    {timeLabel(event.start)} –{" "}
                                    {timeLabel(event.end)}{" "}
                                    <span>
                                      ·{" "}
                                      {event.source === "google"
                                        ? "Google Calendar"
                                        : "Personal"}
                                    </span>
                                  </small>
                                </span>
                                <ArrowUpRight size={16} />
                              </button>
                            ))}
                          {!state.events.some(
                            (e) =>
                              localDate(new Date(e.start)) === selectedDate,
                          ) && (
                            <Empty
                              action={() => edit("events")}
                              label="Add an event"
                            >
                              A little breathing room. Your calendar is clear.
                            </Empty>
                          )}
                        </div>
                        <div className="task-section-label">
                          <span>YOUR NEXT SMALL STEPS</span>
                          <button
                            className="icon-button"
                            aria-label="Add task"
                            onClick={() => edit("tasks")}
                          >
                            <Plus size={17} />
                          </button>
                        </div>
                        {state.tasks
                          .filter(
                            (t) => !t.due_date || t.due_date === selectedDate,
                          )
                          .slice(0, 4)
                          .map(taskRow)}
                        {!state.tasks.some(
                          (t) => !t.due_date || t.due_date === selectedDate,
                        ) && (
                          <p className="muted small">
                            No tasks for this day. Enjoy the space.
                          </p>
                        )}
                      </section>
                      <section className="card reading-card reading-card-inline">
                        <SectionTitle
                          title="A few pages a day"
                          icon={<BookOpen size={20} />}
                          action={() => navigate("books")}
                          label="My bookshelf"
                        />
                        <div className="dashboard-books">
                          {state.books
                            .filter((b) => b.status === "reading")
                            .slice(0, 2)
                            .map((b) => bookCard(b, true))}
                        </div>
                        {!state.books.some((b) => b.status === "reading") && (
                          <Empty
                            action={() => edit("books")}
                            label="Add a book"
                          >
                            Your next chapter is waiting.
                          </Empty>
                        )}
                        <div className="reading-goal">
                          <span>
                            <BookOpen size={16} />
                            {
                              state.books.filter((b) => b.status === "finished")
                                .length
                            }{" "}
                            of {state.profile.reading_goal} books this year
                          </span>
                          <span>One page at a time.</span>
                        </div>
                      </section>
                      <div className="dashboard-note">
                        <Board
                          notes={state.stickers}
                          compact
                          onAdd={() => edit("stickers")}
                          onEdit={(note) => edit("stickers", note)}
                          onMove={(note, x, y) =>
                            update("stickers", note.id, { x, y })
                          }
                        />
                      </div>
                    </div>
                    <aside
                      className="dashboard-rail"
                      aria-label="Daily wellbeing"
                    >
                      <Focus
                        sessions={state.focus_sessions}
                        onComplete={completeFocus}
                        compact
                      />
                      <section className="card habits-card">
                        <SectionTitle
                          title="Little rituals"
                          icon={<Flower size={20} />}
                          action={() => navigate("habits")}
                        />
                        <p className="muted">
                          Small things that make you feel like you.
                        </p>
                        <div className="dashboard-habits">
                          {state.habits.slice(0, 4).map((habit) => (
                            <button
                              className={
                                habit.days.includes(today) ? "checked" : ""
                              }
                              disabled={pending.includes(habit.id)}
                              key={habit.id}
                              onClick={() => void checkin(habit.id)}
                              aria-label={`Check in ${habit.title}`}
                            >
                              <span
                                className="habit-icon"
                                style={{
                                  background: resolveColor(habit.color),
                                }}
                              >
                                <Leaf size={19} />
                              </span>
                              <span>{habit.title}</span>
                              {habit.days.includes(today) ? (
                                <CheckCircle size={23} weight="fill" />
                              ) : (
                                <Circle size={23} />
                              )}
                            </button>
                          ))}
                        </div>
                        {!state.habits.length && (
                          <Empty action={() => edit("habits")}>
                            Start with one small ritual.
                          </Empty>
                        )}
                        <div className="habit-summary">
                          <span>
                            {
                              state.habits.filter((h) => h.days.includes(today))
                                .length
                            }
                            <small> / {state.habits.length}</small>
                          </span>
                          <p>
                            rituals today
                            <br />
                            <strong>Every little bit counts.</strong>
                          </p>
                          <Flower size={40} weight="thin" />
                        </div>
                      </section>
                      <section className="card body-card workout-goal-card">
                        <SectionTitle
                          title="A little movement, every week"
                          icon={<Heart size={20} />}
                          action={() => navigate("wellness")}
                        />
                        <span className="small-label">WORKOUTS THIS WEEK</span>
                        <div className="workout-goal-stat">
                          <strong>{weeklyWorkoutCount}</strong>
                          <span>
                            {weeklyWorkoutGoal > 0
                              ? `/ ${weeklyWorkoutGoal}`
                              : "workouts"}
                          </span>
                        </div>
                        {weeklyWorkoutGoal > 0 ? (
                          <div className="workout-goal-progress">
                            <Progress
                              value={
                                (weeklyWorkoutCount / weeklyWorkoutGoal) * 100
                              }
                            />
                            <p className="small muted">
                              {weeklyWorkoutCount >= weeklyWorkoutGoal
                                ? "Your weekly goal, beautifully done."
                                : "Every time you show up counts."}
                            </p>
                          </div>
                        ) : (
                          <p className="small muted">
                            Move at your own pace, or set a weekly goal.
                          </p>
                        )}
                        <button
                          className="text-button workout-goal-button"
                          onClick={() =>
                            setEditor({
                              collection: "profile",
                              item: state.profile,
                            })
                          }
                        >
                          Edit weekly workout goal
                          <ArrowUpRight size={16} />
                        </button>
                      </section>
                    </aside>
                  </div>
                </>
              )}
              {view === "planner" && (
                <div className="planner-grid">
                  <section className="card calendar-panel">
                    <SectionTitle
                      title="Your calendar"
                      action={() => edit("events")}
                      label="Add event"
                    />
                    <div className="calendar-picker">
                      <button
                        className="icon-button"
                        aria-label="Previous day"
                        onClick={() => {
                          const d = new Date(`${selectedDate}T12:00:00`);
                          d.setDate(d.getDate() - 1);
                          setSelectedDate(localDate(d));
                        }}
                      >
                        <CaretLeft />
                      </button>
                      <input
                        aria-label="Calendar date"
                        type="date"
                        value={selectedDate}
                        onChange={(e) => setSelectedDate(e.target.value)}
                      />
                      <button
                        className="icon-button"
                        aria-label="Next day"
                        onClick={() => {
                          const d = new Date(`${selectedDate}T12:00:00`);
                          d.setDate(d.getDate() + 1);
                          setSelectedDate(localDate(d));
                        }}
                      >
                        <CaretRight />
                      </button>
                      <button
                        className="text-button"
                        onClick={() => setSelectedDate(today)}
                      >
                        Today
                      </button>
                    </div>
                    <div className="agenda">
                      {state.events
                        .filter(
                          (e) => localDate(new Date(e.start)) === selectedDate,
                        )
                        .sort(
                          (a, b) => Date.parse(a.start) - Date.parse(b.start),
                        )
                        .map((event) => (
                          <button
                            className="agenda-event"
                            key={event.id}
                            onClick={() => edit("events", event)}
                          >
                            <span>
                              {timeLabel(event.start)}
                              <small>{timeLabel(event.end)}</small>
                            </span>
                            <div
                              style={{ background: resolveColor(event.color) }}
                            >
                              <strong>{event.title}</strong>
                              <small>
                                {event.source === "google"
                                  ? "Google Calendar"
                                  : "Personal calendar"}
                              </small>
                            </div>
                          </button>
                        ))}
                      {!state.events.some(
                        (e) => localDate(new Date(e.start)) === selectedDate,
                      ) && (
                        <Empty action={() => edit("events")} label="Add event">
                          Your day is an open page.
                        </Empty>
                      )}
                    </div>
                  </section>
                  <section className="card tasks-panel">
                    <SectionTitle
                      title="One small step at a time"
                      action={() => edit("tasks")}
                      label="Add task"
                    />
                    <div className="filter-tabs">
                      {["all", "open", "completed"].map((filter) => (
                        <button
                          key={filter}
                          className={taskFilter === filter ? "active" : ""}
                          onClick={() => setTaskFilter(filter)}
                        >
                          {filter}
                        </button>
                      ))}
                    </div>
                    <label className="search-input">
                      <MagnifyingGlass size={18} />
                      <input
                        placeholder="Find a task…"
                        aria-label="Search tasks"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </label>
                    {state.tasks
                      .filter(
                        (t) =>
                          (taskFilter === "all" ||
                            (taskFilter === "completed"
                              ? t.completed
                              : !t.completed)) &&
                          t.title.toLowerCase().includes(search.toLowerCase()),
                      )
                      .map(taskRow)}
                    {!state.tasks.filter(
                      (t) =>
                        (taskFilter === "all" ||
                          (taskFilter === "completed"
                            ? t.completed
                            : !t.completed)) &&
                        t.title.toLowerCase().includes(search.toLowerCase()),
                    ).length && (
                      <Empty action={() => edit("tasks")} label="Add task">
                        No tasks here. A fresh start feels good.
                      </Empty>
                    )}
                  </section>
                </div>
              )}
              {view === "focus" && (
                <div className="focus-page">
                  <Focus
                    sessions={state.focus_sessions}
                    onComplete={completeFocus}
                  />
                  <section className="card focus-history">
                    <SectionTitle
                      title="Time well spent"
                      icon={<Moon size={20} />}
                    />
                    <div className="focus-stat">
                      <strong>
                        {state.focus_sessions
                          .filter((s) => s.completed)
                          .reduce((n, s) => n + s.duration, 0)}
                      </strong>
                      <span>minutes of intentional focus</span>
                    </div>
                    {[...state.focus_sessions]
                      .reverse()
                      .slice(0, 12)
                      .map((session) => (
                        <button
                          className="session-row"
                          key={session.id}
                          onClick={() => edit("focus_sessions", session)}
                        >
                          <span className="session-icon">
                            <Check size={18} />
                          </span>
                          <div>
                            <strong>{session.duration} minutes of focus</strong>
                            <small>
                              {new Date(session.started_at).toLocaleDateString(
                                "en-GB",
                                { month: "short", day: "numeric" },
                              )}{" "}
                              · {timeLabel(session.started_at)}
                            </small>
                          </div>
                          <ArrowUpRight size={16} />
                        </button>
                      ))}
                    {!state.focus_sessions.length && (
                      <Empty>Your first session is a fresh beginning.</Empty>
                    )}
                  </section>
                </div>
              )}
              {view === "books" && (
                <>
                  <div className="reading-overview">
                    <div className="reading-banner">
                      <BookOpen size={40} weight="thin" />
                      <div>
                        <h2>Your year in stories</h2>
                        <p>
                          {
                            state.books.filter((b) => b.status === "finished")
                              .length
                          }{" "}
                          books finished. {state.profile.reading_goal} worlds to
                          discover.
                        </p>
                      </div>
                      <div>
                        <strong>
                          {
                            state.books.filter((b) => b.status === "finished")
                              .length
                          }
                          <span> / {state.profile.reading_goal}</span>
                        </strong>
                        <Progress
                          value={
                            (state.books.filter((b) => b.status === "finished")
                              .length /
                              state.profile.reading_goal) *
                            100
                          }
                        />
                      </div>
                    </div>
                    {state.habits
                      .filter((habit) => /read/i.test(habit.title))
                      .slice(0, 1)
                      .map((habit) => (
                        <section
                          className="card reading-ritual-card"
                          key={habit.id}
                        >
                          <SectionTitle
                            title={`Reading ritual · ${habit.title}`}
                          />
                          <p className="small muted">
                            Daily check-ins from Little rituals ·{" "}
                            {currentStreak(habit.days)} day streak
                          </p>
                          <div className="week-strip">
                            {days.map((day) => (
                              <button
                                key={day}
                                className={
                                  habit.days.includes(day) ? "selected" : ""
                                }
                                disabled={
                                  pending.includes(habit.id) || day > today
                                }
                                aria-label={`Reading ritual ${day}`}
                                onClick={() => void checkin(habit.id, day)}
                              >
                                <span>
                                  {new Date(
                                    `${day}T12:00:00`,
                                  ).toLocaleDateString("en", {
                                    weekday: "short",
                                  })}
                                </span>
                                <strong>
                                  {habit.days.includes(day) ? (
                                    <Check size={18} />
                                  ) : (
                                    Number(day.slice(-2))
                                  )}
                                </strong>
                              </button>
                            ))}
                          </div>
                        </section>
                      ))}
                  </div>
                  <div className="books-workspace">
                    {[
                      {
                        className: "books-current",
                        statuses: ["reading"] as const,
                      },
                      {
                        className: "books-library",
                        statuses: ["wishlist", "finished"] as const,
                      },
                    ].map((group) => (
                      <div className={group.className} key={group.className}>
                        {group.statuses.map((status) => (
                          <section className="book-section" key={status}>
                            <SectionTitle
                              title={
                                status === "reading"
                                  ? "On your nightstand"
                                  : status === "wishlist"
                                    ? "The next chapter"
                                    : "Loved & finished"
                              }
                            />
                            <div className="books-grid">
                              {state.books
                                .filter((b) => b.status === status)
                                .map((b) => bookCard(b))}
                            </div>
                            {!state.books.some((b) => b.status === status) && (
                              <Empty
                                action={() => edit("books")}
                                label="Add a book"
                              >
                                {status === "reading"
                                  ? "Make room for a good book."
                                  : status === "wishlist"
                                    ? "Save a story for later."
                                    : "Your finished stories will live here."}
                              </Empty>
                            )}
                          </section>
                        ))}
                      </div>
                    ))}
                  </div>
                </>
              )}
              {view === "wellness" && (
                <div className="wellness-grid">
                  <section className="card chart-card measurements-panel">
                    <SectionTitle
                      title="Your body, over time"
                      action={() => edit("measurements")}
                      label="Log measurements"
                    />
                    <p className="muted">
                      A gentle record of your journey. All measurements in
                      centimeters.
                    </p>
                    <label className="calendar-picker">
                      Month{" "}
                      <input
                        type="month"
                        aria-label="Measurement month"
                        value={measurementMonth}
                        onChange={(event) =>
                          setMeasurementMonth(event.target.value)
                        }
                      />
                    </label>
                    <MeasurementChart
                      data={state.measurements.filter((item) =>
                        item.date.startsWith(measurementMonth),
                      )}
                    />
                    <div className="measurement-table">
                      <table>
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Waist</th>
                            <th>Hips</th>
                            <th>Glutes</th>
                            <th>
                              <span className="sr-only">Edit</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {state.measurements
                            .filter((item) =>
                              item.date.startsWith(measurementMonth),
                            )
                            .sort((a, b) => b.date.localeCompare(a.date))
                            .map((m) => (
                              <tr key={m.id}>
                                <td>{m.date}</td>
                                <td>{m.waist}</td>
                                <td>{m.hips}</td>
                                <td>{m.glutes}</td>
                                <td>
                                  <button
                                    className="icon-button"
                                    aria-label={`Edit measurements ${m.date}`}
                                    onClick={() => edit("measurements", m)}
                                  >
                                    <DotsThree size={20} />
                                  </button>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                  <section className="card movement-panel">
                    <SectionTitle
                      title="Movement that feels good"
                      action={() => edit("workouts")}
                      label="Log workout"
                    />
                    <div className="weekly-bars">
                      {days.map((day) => {
                        const minutes = state.workouts
                          .filter((w) => w.date === day)
                          .reduce((n, w) => n + w.duration, 0);
                        return (
                          <div key={day}>
                            <span>{minutes || ""}</span>
                            <i
                              style={{
                                height: `${Math.max(4, Math.min(100, minutes))}%`,
                              }}
                            />
                            <small>
                              {new Date(`${day}T12:00:00`).toLocaleDateString(
                                "en",
                                { weekday: "short" },
                              )}
                            </small>
                          </div>
                        );
                      })}
                    </div>
                    {[...state.workouts]
                      .sort((a, b) => b.date.localeCompare(a.date))
                      .map((workout) => (
                        <button
                          key={workout.id}
                          className="session-row"
                          onClick={() => edit("workouts", workout)}
                        >
                          <span className="session-icon peach">
                            <Heart size={20} />
                          </span>
                          <div>
                            <strong>{workout.title}</strong>
                            <small>
                              {workout.date} · {workout.duration} min
                            </small>
                          </div>
                          <ArrowUpRight size={16} />
                        </button>
                      ))}
                    {!state.workouts.length && (
                      <Empty action={() => edit("workouts")}>
                        A walk counts. A stretch counts. You count.
                      </Empty>
                    )}
                  </section>
                </div>
              )}
              {view === "habits" && (
                <section className="card ritual-page">
                  <div className="ritual-intro">
                    <Flower size={56} weight="thin" />
                    <div>
                      <h2>Keep coming back to yourself.</h2>
                      <p className="muted">
                        Tap a day to mark a ritual. Missing a day is part of
                        being human.
                      </p>
                    </div>
                  </div>
                  <p className="small muted">
                    {state.habits.reduce(
                      (total, habit) =>
                        total +
                        habit.days.filter(
                          (day) => days.includes(day) && day <= today,
                        ).length,
                      0,
                    )}{" "}
                    check-ins this week ·{" "}
                    {state.habits.length
                      ? Math.round(
                          (state.habits.reduce(
                            (total, habit) =>
                              total +
                              habit.days.filter(
                                (day) => days.includes(day) && day <= today,
                              ).length,
                            0,
                          ) /
                            (state.habits.length *
                              days.filter((day) => day <= today).length)) *
                            100,
                        )
                      : 0}
                    % of rituals completed so far
                  </p>
                  <div className="habit-table">
                    <div className="habit-table-header">
                      <span>This week</span>
                      {days.map((day) => (
                        <span key={day}>
                          {new Date(`${day}T12:00:00`).toLocaleDateString(
                            "en",
                            { weekday: "short" },
                          )}
                          <small>{Number(day.slice(-2))}</small>
                        </span>
                      ))}
                    </div>
                    {state.habits.map((habit) => (
                      <div className="habit-table-row" key={habit.id}>
                        <button
                          className="habit-name"
                          onClick={() => edit("habits", habit)}
                        >
                          <span
                            className="habit-icon"
                            style={{ background: resolveColor(habit.color) }}
                          >
                            <Leaf size={20} />
                          </span>
                          <span>
                            <strong>{habit.title}</strong>
                            <small
                              className="muted"
                              style={{ display: "block" }}
                            >
                              {currentStreak(habit.days)} day streak
                            </small>
                          </span>
                          <DotsThree size={18} />
                        </button>
                        {days.map((day) => (
                          <button
                            key={day}
                            className={`habit-day ${habit.days.includes(day) ? "done" : ""} ${day === today ? "today" : ""}`}
                            disabled={pending.includes(habit.id) || day > today}
                            aria-label={`${habit.title} ${day}${habit.days.includes(day) ? " completed" : ""}`}
                            onClick={() => void checkin(habit.id, day)}
                          >
                            {habit.days.includes(day) ? (
                              <Check size={18} />
                            ) : (
                              <span />
                            )}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                  {!state.habits.length && (
                    <Empty
                      action={() => edit("habits")}
                      label="Create a ritual"
                    >
                      Choose something small that feels good.
                    </Empty>
                  )}
                  <button className="add-row" onClick={() => edit("habits")}>
                    <Plus size={20} />
                    Make room for a new ritual
                  </button>
                </section>
              )}
              {view === "board" && (
                <Board
                  notes={state.stickers}
                  onAdd={() => edit("stickers")}
                  onEdit={(note) => edit("stickers", note)}
                  onMove={(note, x, y) => update("stickers", note.id, { x, y })}
                />
              )}
              {view === "shopping" && (
                <WishlistView
                  wishes={state.wishlist}
                  onEdit={(wish) => edit("wishlist", wish)}
                  onAdd={() => edit("wishlist")}
                />
              )}
              {view === "assistant" && <Chat full onRefresh={refresh} />}
              {view === "settings" && (
                <div className="settings-grid">
                  <section className="card">
                    <SectionTitle
                      title="Your little corner"
                      action={() =>
                        setEditor({
                          collection: "profile",
                          item: state.profile,
                        })
                      }
                      label="Edit profile"
                    />
                    <div className="profile-detail">
                      <span className="avatar large-avatar">
                        {state.profile.name.charAt(0)}
                      </span>
                      <h2>{state.profile.name}</h2>
                      <p>{state.profile.city}</p>
                    </div>
                    <dl>
                      <div>
                        <dt>Yearly reading goal</dt>
                        <dd>{state.profile.reading_goal} books</dd>
                      </div>
                      <div>
                        <dt>Weekly workout goal</dt>
                        <dd>
                          {(state.profile.weekly_workout_goal ?? 3) > 0
                            ? `${state.profile.weekly_workout_goal ?? 3} workouts`
                            : "No goal set"}
                        </dd>
                      </div>
                      <div>
                        <dt>Workspace</dt>
                        <dd>
                          {demo ? "Demo · seeded sample content" : "Personal"}
                        </dd>
                      </div>
                    </dl>
                    <button
                      className="button secondary"
                      onClick={async () => {
                        try {
                          authGeneration.current++;
                          authActive.current = false;
                          setPending([]);
                          noteCreateRequest.current = null;
                          clearChatSession();
                          await api("/auth/logout", "POST");
                          setEditor(undefined);
                          setChatOpen(false);
                          setWeather(undefined);
                          setState(undefined);
                          setUnauthorized(true);
                        } catch (e) {
                          authActive.current = true;
                          setError(
                            e instanceof Error
                              ? e.message
                              : "Could not sign out.",
                          );
                        }
                      }}
                    >
                      <SignOut size={18} />
                      Sign out
                    </button>
                  </section>
                  <section className="card">
                    <SectionTitle
                      title="A connected life"
                      icon={<PlugsConnected size={21} />}
                    />
                    <p className="muted">
                      Connect the tools that already feel like home.
                    </p>
                    {extraError && (
                      <p className="error" role="alert">
                        {extraError}
                      </p>
                    )}
                    {integrations.map((integration) => (
                      <div className="integration-row" key={integration.id}>
                        <span className="integration-icon">
                          {integration.name.charAt(0)}
                        </span>
                        <div>
                          <strong>{integration.name}</strong>
                          <p>{integration.description}</p>
                          <span
                            className={`connection-badge ${integration.status}`}
                          >
                            {integration.status.replace("_", " ")}
                          </span>
                        </div>
                        {["google", "notion"].includes(integration.id) && (
                          <button
                            className="button secondary"
                            disabled={
                              integration.status !== "connected" ||
                              pending.includes(integration.id)
                            }
                            onClick={async () => {
                              setPending((p) => [...p, integration.id]);
                              try {
                                const result = await api<{ message?: string }>(
                                  `/integrations/${integration.id}/sync`,
                                  "POST",
                                );
                                setToast(result.message ?? "Sync finished.");
                                await refresh();
                              } catch (e) {
                                setExtraError(
                                  e instanceof Error
                                    ? e.message
                                    : "Could not sync.",
                                );
                              } finally {
                                setPending((p) =>
                                  p.filter((id) => id !== integration.id),
                                );
                              }
                            }}
                          >
                            Sync
                          </button>
                        )}
                      </div>
                    ))}
                    {!integrations.length && !extraError && (
                      <Empty>No connections are available yet.</Empty>
                    )}
                    <p className="small muted">
                      Connection credentials are configured securely on the
                      server. Unconfigured integrations do not sync.
                    </p>
                  </section>
                </div>
              )}
              <footer className="page-footer">
                <span>
                  <Asterisk size={15} /> Made for your kind of life.
                </span>
                <span>A little progress is still progress.</span>
                {state && view !== "assistant" && !chatOpen && (
                  <button
                    className="floating-assistant"
                    onClick={() => setChatOpen(true)}
                  >
                    <Sparkle size={20} weight="fill" />
                    <span>A little help?</span>
                    <span className="shortcut">Luma</span>
                  </button>
                )}
              </footer>
            </>
          )}
        </main>
      </div>
      {chatOpen && view !== "assistant" && (
        <div className="chat-drawer">
          <Chat onClose={() => setChatOpen(false)} onRefresh={refresh} />
        </div>
      )}
      {editor && (
        <Editor
          key={`${editor.collection}-${editor.item && "id" in editor.item ? editor.item.id : "new"}`}
          request={editor}
          onClose={() => setEditor(undefined)}
          onSave={save}
          onDelete={
            editor.item && editor.collection !== "profile" ? remove : undefined
          }
        />
      )}
      <div className={`toast ${toast ? "visible" : ""}`} role="status">
        {toast && (
          <>
            <CheckCircle size={20} weight="fill" />
            {toast}
          </>
        )}
      </div>
    </div>
  );
}
