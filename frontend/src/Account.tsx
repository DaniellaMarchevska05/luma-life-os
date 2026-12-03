import { useEffect, useRef, useState } from "react";
import { ArrowRight, Asterisk } from "@phosphor-icons/react";
import { api } from "./api";

type AccountStatus = {
  registered: boolean;
  username: string | null;
  demo_mode: boolean;
};

function AccountForm({
  mode,
  requireSetupPassword = false,
  onDone,
  onBusyChange,
  onCancel,
}: {
  mode: "create" | "password";
  requireSetupPassword?: boolean;
  onDone: () => Promise<void>;
  onBusyChange?: (busy: boolean) => void;
  onCancel?: () => void;
}) {
  const [username, setUsername] = useState("");
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="account-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        if (password !== confirmation) {
          setError("Your passwords don’t match. Please check them.");
          return;
        }
        setBusy(true);
        onBusyChange?.(true);
        setError("");
        try {
          await api(
            mode === "create" ? "/auth/register" : "/auth/password",
            "POST",
            mode === "create"
              ? { username, password, setup_password: current }
              : { current_password: current, password },
          );
          setCurrent("");
          setPassword("");
          setConfirmation("");
          await onDone();
        } catch (cause) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not save your account.",
          );
        } finally {
          setBusy(false);
          onBusyChange?.(false);
        }
      }}
    >
      {mode === "create" && (
        <label>
          Username
          <input
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            minLength={3}
            maxLength={32}
            pattern="[a-zA-Z0-9_.\-]+"
            required
            disabled={busy}
          />
          <span className="field-hint">
            3–32 letters, numbers, dots, underscores or hyphens.
          </span>
        </label>
      )}
      {(requireSetupPassword || mode === "password") && (
        <label>
          {mode === "create"
            ? "Temporary workspace password"
            : "Current password"}
          <input
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
            maxLength={mode === "create" ? 1024 : 128}
            disabled={busy}
          />
          {mode === "create" && (
            <span className="field-hint">
              Use the password you currently sign in with, once, to keep this
              workspace yours.
            </span>
          )}
        </label>
      )}
      <label>
        {mode === "create" ? "Choose a password" : "New password"}
        <input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={15}
          maxLength={128}
          disabled={busy}
        />
        <span className="field-hint">
          At least 15 characters. A few memorable words work well.
        </span>
      </label>
      <label>
        Confirm password
        <input
          type="password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          required
          minLength={15}
          maxLength={128}
          disabled={busy}
        />
      </label>
      <p className="small muted">
        Save your password in your password manager. Email password recovery
        isn’t available.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="button dark" disabled={busy}>
        {busy
          ? "Saving…"
          : mode === "create"
            ? "Create my account"
            : "Update password"}
        <ArrowRight size={18} />
      </button>
      {onCancel && (
        <button
          type="button"
          className="button secondary"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </button>
      )}
    </form>
  );
}

export function AccountSettings() {
  const [account, setAccount] = useState<AccountStatus>();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const focusAfterCancel = useRef(false);
  useEffect(() => {
    let alive = true;
    api<AccountStatus>("/auth/account")
      .then((value) => {
        if (alive) setAccount(value);
      })
      .catch((cause) => {
        if (alive)
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not load your account.",
          );
      });
    return () => {
      alive = false;
    };
  }, []);
  return (
    <section className="card account-card" id="account">
      <div className="section-heading">
        <h2>Your account</h2>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!account && !error && (
        <p className="muted" role="status">
          Loading account…
        </p>
      )}
      {account?.demo_mode ? (
        <p className="muted">
          Account setup is available in your personal workspace.
        </p>
      ) : (
        account && (
          <>
            <p className="muted">
              {account.registered
                ? `Signed in as ${account.username}.`
                : "Make this space yours with a username and password you choose. Your plans, books and settings stay exactly where they are."}
            </p>
            {!editing && (
              <button
                className="button secondary"
                ref={(button) => {
                  if (button && focusAfterCancel.current) {
                    button.focus();
                    focusAfterCancel.current = false;
                  }
                }}
                onClick={() => {
                  setEditing(true);
                  setNotice("");
                }}
              >
                {account.registered ? "Change password" : "Create my account"}
              </button>
            )}
            {editing && (
              <AccountForm
                mode={account.registered ? "password" : "create"}
                onCancel={() => {
                  focusAfterCancel.current = true;
                  setEditing(false);
                }}
                onDone={async () => {
                  setAccount(await api<AccountStatus>("/auth/account"));
                  setEditing(false);
                  setNotice(
                    account.registered
                      ? "Password updated. Other sessions have been signed out."
                      : "Your account is ready. Next time, sign in with your new username and password. The temporary password no longer works.",
                  );
                }}
              />
            )}
            {notice && (
              <p role="status" className="account-notice">
                {notice}
              </p>
            )}
          </>
        )
      )}
    </section>
  );
}

export function SignIn({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const [account, setAccount] = useState<AccountStatus>();
  const [create, setCreate] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    api<AccountStatus>("/auth/account")
      .then((value) => {
        if (alive) {
          setAccount(value);
          setCreate(!value.registered && !value.demo_mode);
        }
      })
      .catch((cause) => {
        if (alive)
          setError(
            cause instanceof Error ? cause.message : "Could not load sign in.",
          );
      });
    return () => {
      alive = false;
    };
  }, []);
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
      <div className="account-entry">
        <span className="brand">
          <span className="brand-wordmark">luma</span>
          <sup className="brand-registration" aria-hidden="true">
            ®
          </sup>
        </span>
        <h2>{create ? "Your own little space." : "Welcome back."}</h2>
        <p className="muted">
          {create
            ? "Choose your login. Keep everything you’ve already made."
            : "Sign in to settle into your day."}
        </p>
        {!account && !error && <p role="status">Loading sign in…</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {account &&
          (create ? (
            <AccountForm
              mode="create"
              requireSetupPassword
              onBusyChange={setBusy}
              onDone={onSignedIn}
            />
          ) : (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                if (busy) return;
                setBusy(true);
                setError("");
                try {
                  await api("/auth/login", "POST", { username, password });
                  setPassword("");
                  await onSignedIn();
                } catch (cause) {
                  setError(
                    cause instanceof Error
                      ? cause.message
                      : "Could not sign in.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {account.registered && (
                <label>
                  Username
                  <input
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    maxLength={128}
                    disabled={busy}
                  />
                </label>
              )}
              <label>
                {account.registered
                  ? "Password"
                  : "Temporary workspace password"}
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={busy}
                />
              </label>
              <button className="button dark" disabled={busy}>
                {busy ? "Opening your space…" : "Sign in"}
                <ArrowRight size={18} />
              </button>
            </form>
          ))}
        {account && !account.registered && !account.demo_mode && (
          <button
            className="text-button account-switch"
            disabled={busy}
            onClick={() => {
              setCreate(!create);
              setError("");
              setPassword("");
            }}
          >
            {create
              ? "Use the temporary login instead"
              : "Create your own account"}
          </button>
        )}
      </div>
    </div>
  );
}
