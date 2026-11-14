import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { Integration } from "./types";

type Setup = {
  editable: boolean;
  spotify_client_configured?: boolean;
  spotify_redirect_uri?: string;
};
export default function SpotifyConnection({
  item,
  setup,
  onReload,
}: {
  item: Integration;
  setup: Setup;
  onReload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [outcome] = useState(() =>
    new URLSearchParams(window.location.search).get("spotify"),
  );
  const [error, setError] = useState(() =>
    outcome && (outcome !== "connected" || item.status !== "connected")
      ? "Spotify wasn’t connected. Try again and allow recently played access."
      : "",
  );
  const [notice, setNotice] = useState(() =>
    outcome === "connected" && item.status === "connected"
      ? "Spotify is connected. Your last song is on My day."
      : "",
  );
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const url = new URL(window.location.href);
    if (url.searchParams.has("spotify")) {
      url.searchParams.delete("spotify");
      window.history.replaceState(null, "", url);
    }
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
          cause instanceof Error ? cause.message : "Could not connect Spotify.",
        );
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function connect() {
    const { url } = await api<{ url: string }>(
      "/integrations/spotify/authorize",
      "POST",
    );
    if (!alive.current) return;
    const target = new URL(url);
    if (target.origin !== "https://accounts.spotify.com")
      throw new Error("Unexpected Spotify authorization address.");
    window.location.assign(target.href);
  }
  return (
    <div className="spotify-connection">
      <div className="connection-group">
        <div className="integration-row">
          <span className="integration-icon" aria-hidden="true">
            S
          </span>
          <div>
            <strong>Spotify</strong>
            <p>
              Your last song, ready when you are. Read-only listening history.
            </p>
            <span className={`connection-badge ${item.status}`}>
              {item.status === "connected"
                ? "Connected"
                : setup.spotify_client_configured
                  ? "Not connected"
                  : "App setup needed"}
            </span>
          </div>
          <div className="connection-actions">
            <button
              className="button secondary"
              disabled={
                busy || !setup.editable || !setup.spotify_client_configured
              }
              onClick={() => void run(connect)}
            >
              {item.status === "connected"
                ? "Reconnect Spotify"
                : "Connect Spotify"}
            </button>
            {item.status === "connected" && (
              <button
                className="text-button"
                disabled={busy || !setup.editable}
                onClick={() =>
                  void run(async () => {
                    await api("/integrations/spotify/connection", "DELETE");
                    await onReload();
                    if (alive.current)
                      setNotice(
                        "Spotify disconnected. Listening history is no longer fetched.",
                      );
                  })
                }
              >
                Disconnect Spotify
              </button>
            )}
          </div>
        </div>
        {item.status !== "connected" && (
          <p className="google-connection-help">
            {!setup.editable
              ? "Connect Spotify from your personal workspace."
              : setup.spotify_client_configured
                ? "Sign in on Spotify and allow access to your recently played songs."
                : "Spotify needs a one-time app setup for this Luma installation. After that, just connect your Spotify account."}
          </p>
        )}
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
      </div>
      {setup.editable && (
        <details className="connection-developer">
          <summary>Spotify developer setup</summary>
          <div className="connection-setup">
            <h3>Enable Spotify for Luma</h3>
            <p>
              The app operator completes this once. Only a client ID is needed;
              Luma uses a secure sign-in flow without a client secret.
            </p>
            <ol>
              <li>
                Create an app in the{" "}
                <a
                  href="https://developer.spotify.com/dashboard"
                  target="_blank"
                  rel="noreferrer"
                >
                  Spotify developer dashboard
                </a>{" "}
                and enable the Web API.
              </li>
              <li>
                Add this exact redirect address:
                <code className="connection-uri">
                  {setup.spotify_redirect_uri}
                </code>
              </li>
              <li>
                In development mode, the app owner needs Spotify Premium. Add
                the connecting Spotify account to the app’s allowed users.
              </li>
            </ol>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const client_id = String(
                  new FormData(form).get("client_id"),
                ).trim();
                void run(async () => {
                  await api("/integrations/spotify/configure", "POST", {
                    client_id,
                  });
                  form.reset();
                  await onReload();
                  if (alive.current)
                    setNotice(
                      "Spotify app setup saved. Connect or reconnect your Spotify account above.",
                    );
                });
              }}
            >
              <label>
                Spotify client ID
                <input
                  name="client_id"
                  pattern="[a-fA-F0-9]{32}"
                  required
                  autoComplete="off"
                  maxLength={32}
                />
              </label>
              <button className="button dark" disabled={busy}>
                {busy ? "Saving…" : "Save Spotify app setup"}
              </button>
            </form>
            <p className="small muted">
              This connection reads your last played track. It cannot play,
              pause or change your music.
            </p>
          </div>
        </details>
      )}
    </div>
  );
}
