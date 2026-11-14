import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, MusicNotes } from "@phosphor-icons/react";
import { api, ApiError } from "./api";

type Track = {
  id: string;
  name: string;
  artists: string[];
  album: string;
  image_url: string | null;
  url: string;
  uri: string;
  played_at: string | null;
  explicit: boolean;
};
type Recent = {
  status: "connected" | "not_connected" | "empty" | "rate_limited";
  track: Track | null;
  configured?: boolean;
  retry_after?: number;
};

export default function SpotifyWidget({
  onSettings,
}: {
  onSettings: () => void;
}) {
  const [recent, setRecent] = useState<Recent>();
  const [error, setError] = useState("");
  const [reconnect, setReconnect] = useState(false);
  const refresh = useRef<() => void>(() => {});
  useEffect(() => {
    let alive = true,
      pending = false,
      next = 0;
    async function load() {
      if (pending || Date.now() < next) return;
      pending = true;
      try {
        const value = await api<Recent>("/integrations/spotify/recent");
        if (alive) {
          setRecent(value);
          setError("");
          setReconnect(false);
          next = Date.now() + (value.retry_after ?? 30) * 1000;
        }
      } catch (cause) {
        if (alive) {
          setError(
            cause instanceof Error ? cause.message : "Spotify is unavailable.",
          );
          setReconnect(cause instanceof ApiError && cause.status === 409);
        }
      } finally {
        pending = false;
      }
    }
    refresh.current = () => {
      void load();
    };
    void load();
    const visible = () => {
      if (document.visibilityState === "visible") void load();
    };
    const interval = window.setInterval(visible, 60000);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("focus", visible);
    return () => {
      alive = false;
      refresh.current = () => {};
      clearInterval(interval);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("focus", visible);
    };
  }, []);
  const track = recent?.track;
  return (
    <section className="spotify-widget" aria-label="Recently played on Spotify">
      <div className="spotify-widget-heading">
        <img src="/art/spotify-logo.svg" alt="Spotify" width="70" height="21" />
        <span>Last played</span>
        {track && (
          <a
            className="spotify-app"
            href={track.uri}
            aria-label={`Open ${track.name} in the Spotify app`}
          >
            App <ArrowUpRight size={13} />
          </a>
        )}
        {track && (
          <a
            href={track.url}
            target="_blank"
            rel="noopener noreferrer"
            className="spotify-web"
          >
            Web <ArrowUpRight size={13} />
            <span className="sr-only"> player: {track.name}</span>
          </a>
        )}
      </div>
      {track ? (
        <a
          className="spotify-song"
          href={track.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${track.name} by ${track.artists.join(", ")} in Spotify`}
          title={`${track.name} — ${track.artists.join(", ")}`}
        >
          {track.image_url ? (
            <img
              className="spotify-cover"
              src={track.image_url}
              alt={`Album artwork for ${track.album}`}
              referrerPolicy="no-referrer"
              onLoad={(event) => {
                event.currentTarget.style.visibility = "visible";
              }}
              onError={(event) => {
                event.currentTarget.style.visibility = "hidden";
              }}
            />
          ) : (
            <span className="spotify-cover spotify-placeholder">
              <MusicNotes size={26} />
            </span>
          )}
          <span className="spotify-song-copy">
            <strong>{track.name}</strong>
            <span>{track.artists.join(", ")}</span>
            <small>
              {track.explicit && (
                <span className="spotify-explicit" aria-label="Explicit">
                  E
                </span>
              )}
              Open Spotify <ArrowUpRight size={12} />
            </small>
          </span>
        </a>
      ) : (
        <div className="spotify-empty">
          {!recent && !error ? (
            <span role="status">Finding your last song…</span>
          ) : recent?.status === "not_connected" ? (
            <>
              <span>Your day, with a soundtrack.</span>
              <button className="text-button" onClick={onSettings}>
                Connect Spotify <ArrowUpRight size={14} />
              </button>
            </>
          ) : recent?.status === "empty" ? (
            <span>
              Play a song on Spotify. Your latest listen will appear here.
            </span>
          ) : recent?.status === "rate_limited" ? (
            <span>Spotify needs a moment. We’ll check again shortly.</span>
          ) : null}
        </div>
      )}
      {error && (
        <div className="spotify-error" role="status">
          <span>
            {track
              ? "Couldn’t refresh. Showing your last fetched song."
              : error}
          </span>
          <button
            className="text-button"
            onClick={() => (reconnect ? onSettings() : refresh.current())}
          >
            {reconnect ? "Reconnect" : "Retry"}
          </button>
        </div>
      )}
    </section>
  );
}
