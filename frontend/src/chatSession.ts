import type { Message } from "./types";
export interface ChatRequest {
  body: { message: string; conversation_id?: string };
  key: string;
}
interface ChatSession {
  messages: Message[];
  conversation?: string;
  request: ChatRequest | null;
  busy: boolean;
}
const KEY = "luma.chat.v1";
const welcome: Message = {
  id: "welcome",
  role: "assistant",
  text: "Hi, I’m Luma. A little more clarity, a little more room for you. What’s on your mind?",
};
function readSession(): ChatSession {
  try {
    const stored = JSON.parse(
      sessionStorage.getItem(KEY) ?? "null",
    ) as ChatSession | null;
    if (
      stored &&
      Array.isArray(stored.messages) &&
      stored.messages.every(
        (m) =>
          typeof m.id === "string" &&
          typeof m.text === "string" &&
          ["user", "assistant"].includes(m.role),
      )
    )
      return {
        ...stored,
        busy: false,
        request:
          stored.request?.body && typeof stored.request.key === "string"
            ? stored.request
            : null,
      };
  } catch {
    /* storage is optional */
  }
  return { messages: [welcome], request: null, busy: false };
}
let session = readSession();
let epoch = 0;
const listeners = new Set<() => void>();
export const getChatSession = () => session;
export const getChatEpoch = () => epoch;
export function subscribeChat(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function updateChatSession(patch: Partial<ChatSession>) {
  session = { ...session, ...patch };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    /* memory remains available */
  }
  listeners.forEach((listener) => listener());
}
export function clearChatSession() {
  epoch++;
  session = { messages: [welcome], request: null, busy: false };
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
  listeners.forEach((listener) => listener());
}
