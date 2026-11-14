import { useEffect, useRef, useState } from "react";
import { PlugsConnected } from "@phosphor-icons/react";
import { api } from "./api";
import SpotifyConnection from "./SpotifyConnection";
import type { Integration } from "./types";

interface Setup {
  editable: boolean;
  spotify_client_configured?: boolean;
  spotify_redirect_uri?: string;
  google_client_configured: boolean;
  google_redirect_uri: string;
  google_calendar_id: string;
  notion_database_id: string;
}

export default function Connections({
  onSync,
}: {
  onSync: () => Promise<void>;
}) {
  const [items, setItems] = useState<Integration[]>([]);
  const [setup, setSetup] = useState<Setup>();
  const [editing, setEditing] = useState<"google" | "notion" | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome] = useState(() =>
    new URLSearchParams(window.location.search).get("google"),
  );
  const [error, setError] = useState(() =>
    outcome && outcome !== "connected"
      ? "Google Calendar wasn’t connected. Try again and allow read-only calendar access when Google asks."
      : "",
  );
  const [notice, setNotice] = useState(() =>
    outcome === "connected"
      ? "Google Calendar is connected. Choose Sync to import your events."
      : "",
  );
  const alive = useRef(true);

  async function load() {
    const [connections, configuration] = await Promise.all([
      api<Integration[]>("/integrations"),
      api<Setup>("/integrations/setup"),
    ]);
    if (alive.current) {
      setItems(connections);
      setSetup(configuration);
    }
  }
  useEffect(() => {
    alive.current = true;
    const result = new URLSearchParams(window.location.search).get("google");
    if (result) {
      const url = new URL(window.location.href);
      url.searchParams.delete("google");
      window.history.replaceState(null, "", url);
    }
    void load().catch((cause: unknown) => {
      if (alive.current)
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not load connections.",
        );
    });
    return () => {
      alive.current = false;
    };
  }, []);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (cause) {
      if (alive.current)
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not complete the connection.",
        );
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function authorize() {
    const result = await api<{ url: string }>(
      "/integrations/google/authorize",
      "POST",
    );
    if (!alive.current) return;
    const url = new URL(result.url);
    if (url.origin !== "https://accounts.google.com")
      throw new Error("Unexpected Google authorization address.");
    window.location.assign(url.href);
  }

  return (
    <section className="card connections">
      <div className="section-heading">
        <h2>
          <PlugsConnected size={21} />A connected life
        </h2>
      </div>
      <p className="muted">Connect the tools that already feel like home.</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="connection-notice" role="status">
          {notice}
        </p>
      )}
      {!setup && (
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => void run(load)}
        >
          Reload connections
        </button>
      )}
      {items
        .filter((item) => item.id !== "spotify")
        .map((item) => (
          <div className="connection-group" key={item.id}>
            <div className="integration-row">
              <span className="integration-icon" aria-hidden="true">
                {item.name.charAt(0)}
              </span>
              <div>
                <strong>{item.name}</strong>
                <p>
                  {item.id === "google"
                    ? "Bring your Google events into your plan. Read-only access."
                    : item.description}
                </p>
                <span className={`connection-badge ${item.status}`}>
                  {item.id === "google" &&
                  item.status !== "connected" &&
                  setup &&
                  !setup.google_client_configured
                    ? "App setup needed"
                    : item.status === "not_configured"
                      ? "Not connected"
                      : item.status.replaceAll("_", " ")}
                </span>
              </div>
              {item.id !== "openai" && (
                <div className="connection-actions">
                  <button
                    className="button secondary"
                    disabled={
                      busy ||
                      !setup?.editable ||
                      (item.id === "google" &&
                        item.status !== "connected" &&
                        !setup.google_client_configured)
                    }
                    aria-describedby={
                      item.id === "google" && item.status !== "connected"
                        ? "google-connection-help"
                        : undefined
                    }
                    onClick={() => {
                      if (item.id === "google" && item.status !== "connected")
                        void run(authorize);
                      else
                        setEditing(
                          editing === item.id
                            ? null
                            : (item.id as "google" | "notion"),
                        );
                    }}
                  >
                    {item.status === "connected"
                      ? "Manage"
                      : item.id === "google"
                        ? "Connect Google"
                        : "Set up"}
                  </button>
                  {item.status === "connected" && (
                    <button
                      className="button dark"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          const result = await api<{
                            imported: number;
                            tasks_imported?: number;
                            status: string;
                          }>(`/integrations/${item.id}/sync`, "POST");
                          if (result.status !== "connected")
                            throw new Error(
                              "Connect this account before syncing.",
                            );
                          await onSync();
                          await load();
                          if (alive.current)
                            setNotice(
                              item.id === "google"
                                ? `${result.imported} calendar events synced.`
                                : `${result.imported} pages indexed${result.tasks_imported ? ` and ${result.tasks_imported} tasks imported` : ""}.${result.imported === 0 ? " Share pages with your Notion connection, then sync again." : ""}`,
                            );
                        })
                      }
                    >
                      {busy ? "Working…" : "Sync"}
                    </button>
                  )}
                </div>
              )}
            </div>
            {item.id === "google" && item.status !== "connected" && setup && (
              <p className="google-connection-help" id="google-connection-help">
                {!setup.editable
                  ? "Connect your calendar from your personal workspace. Connections are unavailable in this demo."
                  : setup.google_client_configured
                    ? "Choose your Google account, then allow Luma to read your calendar. You sign in securely on Google’s own page."
                    : "Google Calendar isn’t enabled for this Luma installation yet. Its operator needs to complete Developer setup below once. Then you can connect with your Google account."}
              </p>
            )}
            {editing === item.id && setup && (
              <div className="connection-setup">
                {item.id === "google" ? (
                  <>
                    <h3>Your Google connection</h3>
                    <p>
                      Luma reads your events; it cannot change your Google
                      calendar.
                    </p>
                    {setup.google_client_configured && (
                      <button
                        className="button dark"
                        disabled={busy}
                        onClick={() => void run(authorize)}
                      >
                        Reconnect Google
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <h3>Connect Notion</h3>
                    <ol>
                      <li>
                        Create an <strong>internal connection</strong> in the{" "}
                        <a
                          href="https://www.notion.so/profile/integrations"
                          target="_blank"
                          rel="noreferrer"
                        >
                          Notion developer portal
                        </a>{" "}
                        for your workspace. Enable <strong>Read content</strong>
                        ; Luma does not need write permissions.
                      </li>
                      <li>
                        Copy its internal connection token from Configuration
                        and enter it below.
                      </li>
                      <li>
                        On each Notion page you want Luma to read, open{" "}
                        <strong>••• → Connections</strong> and add your
                        connection. Then sync here.
                      </li>
                    </ol>
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        const form = event.currentTarget;
                        const fields = new FormData(form);
                        void run(async () => {
                          await api("/integrations/notion/configure", "POST", {
                            token: String(fields.get("token")).trim(),
                            database_id: String(
                              fields.get("database_id"),
                            ).trim(),
                          });
                          form.reset();
                          await load();
                          if (alive.current) {
                            setNotice(
                              "Notion is connected. Share the pages you want to import, then choose Sync.",
                            );
                            setEditing(null);
                          }
                        });
                      }}
                    >
                      <label>
                        Notion connection token
                        <input
                          name="token"
                          type="password"
                          required
                          autoComplete="new-password"
                        />
                      </label>
                      <label>
                        Task database ID{" "}
                        <span className="muted">(optional)</span>
                        <input
                          name="database_id"
                          defaultValue={setup.notion_database_id}
                          autoComplete="off"
                          pattern="([a-fA-F0-9]{32}|[a-fA-F0-9-]{36})?"
                        />
                        <small>
                          Leave blank to index shared pages only. Add a shared
                          database ID to import its pages as tasks.
                        </small>
                      </label>
                      <button className="button dark" disabled={busy}>
                        {busy ? "Verifying…" : "Verify and connect Notion"}
                      </button>
                    </form>
                  </>
                )}
                {item.id === "notion" && (
                  <p className="small muted">
                    Credentials stay on this Luma server and are never returned
                    to the browser after saving.
                  </p>
                )}
                <div className="connection-actions">
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={() => setEditing(null)}
                  >
                    {item.id === "google" ? "Close" : "Close setup"}
                  </button>
                  {item.status === "connected" && (
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await api(
                            `/integrations/${item.id}/connection`,
                            "DELETE",
                          );
                          await load();
                          if (alive.current) {
                            setEditing(null);
                            setNotice(
                              `${item.name} disconnected from Luma. Imported records are kept. You can also revoke access in your provider account.`,
                            );
                          }
                        })
                      }
                    >
                      Disconnect from Luma
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
      {setup &&
        items
          .filter((item) => item.id === "spotify")
          .map((item) => (
            <SpotifyConnection
              key={item.id}
              item={item}
              setup={setup}
              onReload={load}
            />
          ))}
      {setup?.editable && items.some((item) => item.id === "google") && (
        <details className="connection-developer">
          <summary>Developer setup</summary>
          <div className="connection-setup">
            <h3>Enable Google for this Luma installation</h3>
            <p>
              The app operator completes this once. Afterward, connecting a
              calendar only requires signing in with Google and approving
              access.
            </p>
            <ol>
              <li>
                Open{" "}
                <a
                  href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com"
                  target="_blank"
                  rel="noreferrer"
                >
                  Google Cloud
                </a>
                , choose or create a project, and enable the Google Calendar
                API.
              </li>
              <li>
                In{" "}
                <a
                  href="https://console.cloud.google.com/auth/overview"
                  target="_blank"
                  rel="noreferrer"
                >
                  Google Auth Platform
                </a>
                , set the app name to Luma, complete the consent-screen details,
                and add your Google email as a test user if the app is in
                testing.
              </li>
              <li>
                Create an OAuth client with application type{" "}
                <strong>Web application</strong>. Add this exact authorized
                redirect URI:
                <code className="connection-uri">
                  {setup.google_redirect_uri}
                </code>
              </li>
              <li>
                Save its client ID and secret below. Then use Connect Google
                above to choose a Google account and approve read-only calendar
                access.
              </li>
            </ol>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const fields = new FormData(form);
                void run(async () => {
                  await api("/integrations/google/configure", "POST", {
                    client_id: String(fields.get("client_id")).trim(),
                    client_secret: String(fields.get("client_secret")).trim(),
                    calendar_id:
                      String(fields.get("calendar_id")).trim() || "primary",
                  });
                  form.reset();
                  await load();
                  if (alive.current)
                    setNotice(
                      "Google app setup saved. You can now connect or manage your Google account above.",
                    );
                });
              }}
            >
              <label>
                Google client ID
                <input
                  name="client_id"
                  required
                  autoComplete="off"
                  placeholder="…apps.googleusercontent.com"
                />
              </label>
              <label>
                Google client secret
                <input
                  name="client_secret"
                  type="password"
                  required
                  autoComplete="new-password"
                />
              </label>
              <label>
                Calendar ID
                <input
                  name="calendar_id"
                  defaultValue={setup.google_calendar_id}
                  autoComplete="off"
                />
                <small>Leave “primary” to use your main calendar.</small>
              </label>
              <button className="button dark" disabled={busy}>
                {busy ? "Saving…" : "Save Google app setup"}
              </button>
            </form>

            <p className="small muted">
              Google apps in testing can require reconnection after seven days.
              Luma renews access automatically while Google permits it.
            </p>
            <p className="small muted">
              Client credentials stay on this Luma server and are never returned
              to the browser after saving.
            </p>
          </div>
        </details>
      )}
      {setup && !setup.editable && (
        <p className="small muted">
          Account setup is available in an owner-protected workspace. Demo mode
          cannot save credentials.
        </p>
      )}
    </section>
  );
}
