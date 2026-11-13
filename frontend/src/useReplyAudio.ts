import { useCallback, useEffect, useRef, useState } from "react";
import { getChatEpoch } from "./chatSession";
import type { Message } from "./types";

export function replyText(message: Message): string {
  return [
    message.text,
    message.approval?.summary,
    ...(message.approval?.details ?? []),
    message.approval
      ? "Please approve or decline this change in the chat."
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function chunks(text: string): string[] {
  const result: string[] = [];
  let remaining = text.trim();
  while (remaining.length > 1400) {
    let end = remaining.lastIndexOf(" ", 1400);
    if (end < 700) end = 1400;
    result.push(remaining.slice(0, end));
    remaining = remaining.slice(end).trimStart();
  }
  if (remaining) result.push(remaining);
  return result;
}

export function useReplyAudio() {
  const [enabled, setEnabled] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const enabledRef = useRef(false);
  const context = useRef<AudioContext | null>(null);
  const source = useRef<AudioBufferSourceNode | null>(null);
  const request = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const mounted = useRef(true);
  const finishPlayback = useRef<(() => void) | null>(null);

  const release = useCallback(() => {
    generation.current++;
    request.current?.abort();
    request.current = null;
    if (source.current) {
      source.current.onended = null;
      try {
        source.current.stop();
      } catch {
        /* already stopped */
      }
      source.current.disconnect();
      source.current = null;
    }
    finishPlayback.current?.();
    finishPlayback.current = null;
  }, []);
  const stop = useCallback(() => {
    release();
    setActiveId(null);
    setPreparing(false);
  }, [release]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      release();
      void context.current?.close();
      context.current = null;
    };
  }, [release]);

  // Called directly from a click/send gesture so Safari can unlock audio before
  // network requests finish. If blocked, Listen remains an explicit retry.
  const unlock = useCallback(() => {
    try {
      context.current ??= new AudioContext();
      return context.current.resume();
    } catch {
      return Promise.reject(
        new Error("Audio playback is unavailable in this browser."),
      );
    }
  }, []);
  const prepare = useCallback(() => {
    if (enabledRef.current) void unlock().catch(() => {});
  }, [unlock]);
  const toggle = useCallback(() => {
    const next = !enabledRef.current;
    enabledRef.current = next;
    setEnabled(next);
    setError("");
    if (next)
      void unlock().catch(() => {
        if (mounted.current)
          setError("Tap Listen on a reply to enable audio in your browser.");
      });
    else stop();
  }, [stop, unlock]);

  const play = useCallback(
    async (message: Message) => {
      if (!mounted.current) return;
      release();
      const current = generation.current;
      const epoch = getChatEpoch();
      const valid = () =>
        mounted.current &&
        current === generation.current &&
        epoch === getChatEpoch();
      setActiveId(message.id);
      setPreparing(true);
      setError("");
      const abort = new AbortController();
      request.current = abort;
      try {
        await unlock();
        if (!valid()) return;
        const ctx = context.current!;
        if (ctx.state !== "running")
          throw new Error("Tap Listen to allow audio playback.");
        for (const text of chunks(replyText(message))) {
          const response = await fetch("/api/assistant/speech", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text }),
            signal: abort.signal,
          });
          if (!valid()) return;
          if (response.status === 401)
            window.dispatchEvent(new Event("luma:unauthorized"));
          if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            throw new Error(
              typeof data.detail === "string"
                ? data.detail
                : "Could not prepare audio. Try Listen again.",
            );
          }
          const buffer = await ctx.decodeAudioData(
            await response.arrayBuffer(),
          );
          if (!valid()) return;
          const node = ctx.createBufferSource();
          node.buffer = buffer;
          node.connect(ctx.destination);
          source.current = node;
          setPreparing(false);
          await new Promise<void>((resolve) => {
            finishPlayback.current = resolve;
            node.onended = () => {
              node.disconnect();
              if (source.current === node) source.current = null;
              finishPlayback.current = null;
              resolve();
            };
            node.start();
          });
          if (!valid()) return;
          setPreparing(true);
        }
      } catch (cause) {
        if (valid())
          setError(
            cause instanceof Error
              ? cause.message
              : "Audio could not play. Your written reply is still available.",
          );
      } finally {
        if (valid()) {
          release();
          setActiveId(null);
          setPreparing(false);
        }
      }
    },
    [release, unlock],
  );

  return {
    enabled,
    enabledRef,
    activeId,
    preparing,
    error,
    play,
    stop,
    toggle,
    prepare,
  };
}
