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
    return () => recognition.current?.abort();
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
  async function send(message = input) {
    if (!message.trim() || busy) return;
    if (getChatSession().request?.body.message !== message)
      updateChatSession({
        request: {
          body: { message, conversation_id: conversation },
          key: crypto.randomUUID(),
        },
      });
    const request = getChatSession().request!;
    const epoch = getChatEpoch();
    setInput("");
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
      setInput(message);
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
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const browser = window as SpeechWindow;
    const Recognition =
      browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceNotice(
        "Browser dictation is not available here. You can type your message below.",
      );
      return;
    }
    const speech = new Recognition();
    recognition.current = speech;
    speech.lang = "en-US";
    speech.interimResults = false;
    speech.onresult = (e) => {
      setInput(
        Array.from(e.results)
          .map((result) => result[0].transcript)
          .join(" "),
      );
      setVoiceNotice("Dictation ready. Review the text, then send it to Luma.");
    };
    speech.onerror = (e) => {
      setListening(false);
      setVoiceNotice(
        e.error === "not-allowed"
          ? "Microphone permission was denied. Enable it in browser settings to use dictation."
          : `Dictation stopped: ${e.error}. You can type instead.`,
      );
    };
    speech.onend = () => setListening(false);
    try {
      speech.start();
      setListening(true);
      setVoiceNotice(
        "Browser speech recognition is listening. Audio is handled by your browser’s speech service.",
      );
    } catch {
      setVoiceNotice("Could not start the microphone. Please try again.");
    }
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
          onChange={(e) => setInput(e.target.value)}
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
