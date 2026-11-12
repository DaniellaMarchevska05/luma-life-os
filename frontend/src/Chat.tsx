import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowUp,
  Microphone,
  Stop,
  Sparkle,
  X,
  Check,
  Waveform,
} from "@phosphor-icons/react";
import { api, ApiError } from "./api";
import RealtimeVoice from "./RealtimeVoice";
import {
  getChatSession,
  getChatEpoch,
  subscribeChat,
  updateChatSession,
} from "./chatSession";
import type { ChatResponse, Message } from "./types";
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult:
    | ((event: {
        results: ArrayLike<ArrayLike<{ transcript: string }>>;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};
export default function Chat({
  onRefresh,
  full = false,
  onClose,
}: {
  onRefresh: () => Promise<void>;
  full?: boolean;
  onClose?: () => void;
}) {
  const session = useSyncExternalStore(subscribeChat, getChatSession);
  const { messages, conversation, busy } = session;
  const setMessages = (update: (messages: Message[]) => Message[]) =>
    updateChatSession({ messages: update(getChatSession().messages) });
  const setConversation = (value: string) =>
    updateChatSession({ conversation: value });
  const setBusy = (value: boolean) => updateChatSession({ busy: value });
  const [input, setInput] = useState(session.request?.body.message ?? "");
  const [error, setError] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState("");
  const [mode, setMode] = useState("Checking connection");
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const inputRef = useRef(input);
  const wantsDictation = useRef(false);
  const restartDictation = useRef<ReturnType<typeof setTimeout> | null>(null);
  function updateInput(value: string) {
    inputRef.current = value;
    setInput(value);
  }
  function releaseDictation() {
    wantsDictation.current = false;
    if (restartDictation.current !== null)
      clearTimeout(restartDictation.current);
    restartDictation.current = null;
    const speech = recognition.current;
    recognition.current = null;
    if (speech) {
      speech.onresult = null;
      speech.onerror = null;
      speech.onend = null;
      speech.abort();
    }
  }
  function cancelDictation() {
    releaseDictation();
    setListening(false);
    setVoiceNotice("");
  }
  const end = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (full) return;
    const previous = document.activeElement;
    composer.current?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, [full]);
  useEffect(() => {
    api<{ mode: string }>("/assistant/status")
      .then((s) =>
        setMode(s.mode === "live" ? "Live assistant" : "Demo assistant"),
      )
      .catch(() => setMode("Assistant unavailable"));
    return () => releaseDictation();
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, busy]);
  function addResponse(response: ChatResponse) {
    setConversation(response.conversation_id);
    setMode(response.mode === "live" ? "Live assistant" : "Demo assistant");
    setMessages((m) => [
      ...m,
      {
        id: crypto.randomUUID(),
        role: "assistant",
        text: response.message,
        approval: response.approval,
        mode: response.mode,
      },
    ]);
  }
  async function send(message = inputRef.current) {
    if (!message.trim() || busy) return;
    cancelDictation();
    if (getChatSession().request?.body.message !== message)
      updateChatSession({
        request: {
          body: { message, conversation_id: conversation },
          key: crypto.randomUUID(),
        },
      });
    const request = getChatSession().request!;
    const epoch = getChatEpoch();
    updateInput("");
    setError("");
    setBusy(true);
    setMessages((m) =>
      m.at(-1)?.role === "user" && m.at(-1)?.text === message
        ? m
        : [...m, { id: crypto.randomUUID(), role: "user", text: message }],
    );
    try {
      const response = await api<ChatResponse>(
        "/assistant/chat",
        "POST",
        request.body,
        request.key,
      );
      if (epoch !== getChatEpoch()) return;
      addResponse(response);
      updateChatSession({ request: null });
      await onRefresh().catch(() =>
        setError(
          "Response received, but the workspace could not refresh. Your request was not repeated.",
        ),
      );
    } catch (e) {
      if (epoch !== getChatEpoch()) return;
      if (e instanceof ApiError && e.status === 404 && conversation) {
        updateChatSession({ conversation: undefined, request: null });
        setError(
          "This conversation is no longer available. Your message is ready to send as a new conversation.",
        );
      } else {
        setError(
          e instanceof Error ? e.message : "Could not send your message.",
        );
      }
      if (!inputRef.current) updateInput(message);
    } finally {
      if (epoch === getChatEpoch()) setBusy(false);
    }
  }
  async function approve(id: string, approved: boolean) {
    const epoch = getChatEpoch();
    setBusy(true);
    setError("");
    try {
      const response = await api<ChatResponse>(
        "/assistant/approve",
        "POST",
        {
          approval_id: id,
          approved,
        },
        `approval-${id}-${approved}`,
      );
      if (epoch !== getChatEpoch()) return;
      setMessages((m) =>
        m.map((item) =>
          item.approval?.id === id ? { ...item, approval: undefined } : item,
        ),
      );
      addResponse(response);
      await onRefresh().catch(() =>
        setError("Approval processed, but the workspace could not refresh."),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not process approval.");
    } finally {
      if (epoch === getChatEpoch()) setBusy(false);
    }
  }
  function voice() {
    if (wantsDictation.current) {
      wantsDictation.current = false;
      if (restartDictation.current !== null)
        clearTimeout(restartDictation.current);
      restartDictation.current = null;
      recognition.current?.stop();
      setListening(false);
      setVoiceNotice(
        "Dictation paused. Your text is kept; tap the microphone to continue.",
      );
      return;
    }
    if (busy) return;
    const browser = window as SpeechWindow;
    const Recognition =
      browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceNotice(
        "Browser dictation is not available here. You can type your message below.",
      );
      return;
    }
    // Invalidate a previous recording that is still delivering its final events.
    releaseDictation();
    wantsDictation.current = true;
    const epoch = getChatEpoch();
    function startSegment() {
      restartDictation.current = null;
      if (!wantsDictation.current || epoch !== getChatEpoch()) return;
      const speech = new Recognition!();
      const prefix = inputRef.current;
      recognition.current = speech;
      speech.lang = "en-US";
      speech.continuous = true;
      speech.interimResults = true;
      speech.onresult = (event) => {
        if (recognition.current !== speech || epoch !== getChatEpoch()) return;
        // Results are cumulative for this recognition session. Replace only its
        // speech suffix so interim revisions don't duplicate words or erase the draft.
        const transcript = Array.from(event.results)
          .map((result) => result[0]?.transcript ?? "")
          .join(" ")
          .trim();
        const separator =
          prefix && transcript && !/\s$/.test(prefix) ? " " : "";
        updateInput(prefix + separator + transcript);
      };
      speech.onerror = (event) => {
        if (recognition.current !== speech || epoch !== getChatEpoch()) return;
        // Silence can end a browser session even in continuous mode. onend
        // starts another session while the user still wants to dictate.
        if (event.error === "no-speech") return;
        releaseDictation();
        setListening(false);
        setVoiceNotice(
          event.error === "not-allowed" || event.error === "service-not-allowed"
            ? "Microphone permission was denied. Your text is kept. Enable access in browser settings to continue."
            : "Dictation was interrupted. Your text is kept; tap the microphone to try again.",
        );
      };
      speech.onend = () => {
        if (recognition.current !== speech || epoch !== getChatEpoch()) return;
        recognition.current = null;
        speech.onresult = null;
        speech.onerror = null;
        speech.onend = null;
        if (wantsDictation.current) {
          restartDictation.current = setTimeout(startSegment, 250);
        } else {
          setListening(false);
        }
      };
      try {
        speech.start();
        setListening(true);
      } catch {
        releaseDictation();
        setListening(false);
        setVoiceNotice(
          "Could not start the microphone. Your text is kept; please try again.",
        );
      }
    }
    setVoiceNotice(
      "Take your time. Dictation stays on until you tap Stop or send. Audio is handled by your browser’s speech service.",
    );
    startSegment();
  }
  return (
    <section
      className={`chat-panel ${full ? "full" : ""}`}
      aria-label="Luma AI assistant"
      onKeyDown={(event) => {
        if (event.key === "Escape" && onClose) {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <header>
        <div className="assistant-avatar">
          <Sparkle size={24} weight="fill" />
        </div>
        <div>
          <h2>Your day, a little lighter.</h2>
          <span className="small muted">
            <span className="status-dot" />
            {mode}
          </span>
        </div>
        {onClose && (
          <button
            className="icon-button"
            aria-label="Close assistant"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        )}
      </header>
      <RealtimeVoice
        onResult={(result) => {
          addResponse(result);
          void onRefresh().catch(() =>
            setError(
              "Voice response received, but the workspace could not refresh.",
            ),
          );
        }}
      />
      <div className="chat-messages" role="log" aria-label="Conversation">
        {messages.map((message) => (
          <div key={message.id} className={`message ${message.role}`}>
            <span className="message-author">
              {message.role === "assistant" ? "Luma" : "You"}
            </span>
            <p>{message.text}</p>
            {message.approval && (
              <div className="approval">
                <span className="eyebrow">Confirm change</span>
                <h3>{message.approval.summary}</h3>
                {message.approval.details?.map((detail, index) => (
                  <p key={index}>{detail}</p>
                ))}
                <p>Luma will only make this change with your permission.</p>
                <div>
                  <button
                    className="button dark"
                    disabled={busy}
                    onClick={() => void approve(message.approval!.id, true)}
                  >
                    <Check /> Approve
                  </button>
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={() => void approve(message.approval!.id, false)}
                  >
                    Decline
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
        {busy && (
          <p className="thinking" role="status">
            Luma is thinking<span>•••</span>
          </p>
        )}
        <div ref={end} />
      </div>
      {messages.length < 3 && (
        <div className="chat-suggestions">
          {[
            "Plan my day",
            "Add task: Take a mindful walk",
            "Find a ceramic coffee cup",
          ].map((text) => (
            <button disabled={busy} key={text} onClick={() => void send(text)}>
              {text}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {voiceNotice && (
        <p className="voice-notice" role="status">
          <Waveform size={16} />
          {voiceNotice}
        </p>
      )}
      <form
        className="chat-input"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea
          ref={composer}
          aria-label="Message Luma"
          placeholder="A thought, a plan, a little help…"
          value={input}
          rows={2}
          onChange={(e) => {
            // A queued speech result must never overwrite a manual correction.
            cancelDictation();
            updateInput(e.target.value);
          }}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <div>
          <span className="small muted">
            {listening ? "Listening…" : "A little help, always within reach"}
          </span>
          <button
            type="button"
            className={`icon-button ${listening ? "recording" : ""}`}
            aria-label={
              listening ? "Stop dictation" : "Start browser voice dictation"
            }
            onClick={voice}
            disabled={busy && !listening}
            aria-pressed={listening}
          >
            {listening ? <Stop weight="fill" /> : <Microphone size={20} />}
          </button>
          <button
            className="send-button"
            aria-label="Send message"
            disabled={busy || !input.trim()}
          >
            <ArrowUp size={22} />
          </button>
        </div>
      </form>
      <p className="chat-disclaimer">
        AI can make mistakes. Review suggestions and approvals.
      </p>
    </section>
  );
}
