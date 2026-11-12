import { useEffect, useRef, useState } from "react";
import { PlugsConnected } from "@phosphor-icons/react";
import { api } from "./api";
import type { Integration } from "./types";

interface Setup {
  editable: boolean;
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
      ? "Google connection was not completed. Check the redirect address, test-user access and Calendar permission, then reconnect."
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
      {items.map((item) => (
        <div className="connection-group" key={item.id}>
          <div className="integration-row">
            <span className="integration-icon" aria-hidden="true">
              {item.name.charAt(0)}
            </span>
            <div>
              <strong>{item.name}</strong>
              <p>{item.description}</p>
              <span className={`connection-badge ${item.status}`}>
                {item.status === "not_configured"
                  ? "Not connected"
                  : item.status.replaceAll("_", " ")}
              </span>
            </div>
            {item.id !== "openai" && (
              <div className="connection-actions">
                <button
                  className="button secondary"
                  disabled={busy || !setup?.editable}
                  onClick={() =>
                    setEditing(
                      editing === item.id
                        ? null
                        : (item.id as "google" | "notion"),
                    )
                  }
                >
                  {item.status === "connected" ? "Manage" : "Set up"}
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
          {editing === item.id && setup && (
            <div className="connection-setup">
              {item.id === "google" ? (
                <>
                  <h3>Connect Google Calendar</h3>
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
                      Continue with Google
                    </button>
                  )}
                  <details open={!setup.google_client_configured}>
                    <summary>One-time Google setup</summary>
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
                        , choose or create a project, and enable the Google
                        Calendar API.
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
                        , set the app name to Luma, complete the consent-screen
                        details, and add your Google email as a test user if the
                        app is in testing.
                      </li>
                      <li>
                        Create an OAuth client with application type{" "}
                        <strong>Web application</strong>. Add this exact
                        authorized redirect URI:
                        <code className="connection-uri">
                          {setup.google_redirect_uri}
                        </code>
                      </li>
                      <li>
                        Enter its client ID and secret below. Google will then
                        ask you to allow read-only calendar access.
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
                            client_secret: String(
                              fields.get("client_secret"),
                            ).trim(),
                            calendar_id:
                              String(fields.get("calendar_id")).trim() ||
                              "primary",
                          });
                          form.reset();
                          await load();
                          await authorize();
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
                        <small>
                          Leave “primary” to use your main calendar.
                        </small>
                      </label>
                      <button className="button dark" disabled={busy}>
                        {busy ? "Connecting…" : "Save and continue with Google"}
                      </button>
                    </form>
                  </details>
                  <p className="small muted">
                    Google apps in testing can require reconnection after seven
                    days. Luma renews access automatically while Google permits
                    it.
                  </p>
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
                      for your workspace. Enable <strong>Read content</strong>;
                      Luma does not need write permissions.
                    </li>
                    <li>
                      Copy its internal connection token from Configuration and
                      enter it below.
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
                          database_id: String(fields.get("database_id")).trim(),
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
                      Task database ID <span className="muted">(optional)</span>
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
              <p className="small muted">
                Credentials stay on this Luma server and are never returned to
                the browser after saving.
              </p>
              <div className="connection-actions">
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() => setEditing(null)}
                >
                  Close setup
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
      {setup && !setup.editable && (
        <p className="small muted">
          Account setup is available in an owner-protected workspace. Demo mode
          cannot save credentials.
        </p>
      )}
    </section>
  );
}
