import { useEffect, useRef, useState } from "react";
import {
  Microphone,
  PhoneDisconnect,
  SpeakerHigh,
  Waveform,
} from "@phosphor-icons/react";
import type { ChatResponse } from "./types";

type VoiceEvent = {
  type: string;
  delta?: string;
  transcript?: string;
  message?: string;
  code?: string;
  error?: { message?: string };
  result?: ChatResponse;
};
const PCM_RATE = 24000;
function encodePCM(samples: Float32Array, rate: number): string {
  const ratio = rate / PCM_RATE;
  const output = new Int16Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < output.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += samples[j];
    const sample = Math.max(-1, Math.min(1, sum / Math.max(1, end - start)));
    output[i] = sample < 0 ? sample * 32768 : sample * 32767;
  }
  const bytes = new Uint8Array(output.buffer);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
export default function RealtimeVoice({
  onResult,
  onActiveChange,
}: {
  onResult: (result: ChatResponse) => void;
  onActiveChange?: (active: boolean) => void;
}) {
  const [status, setStatus] = useState<
    "off" | "connecting" | "listening" | "speaking"
  >("off");
  const [error, setError] = useState("");
  const [transcript, setTranscript] = useState("");
  const socket = useRef<WebSocket | null>(null);
  const context = useRef<AudioContext | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const processor = useRef<AudioWorkletNode | null>(null);
  const playback = useRef<AudioBufferSourceNode[]>([]);
  const playbackTime = useRef(0);
  const generation = useRef(0);
  const resultHandler = useRef(onResult);
  const activityHandler = useRef(onActiveChange);
  useEffect(() => {
    resultHandler.current = onResult;
    activityHandler.current = onActiveChange;
  }, [onResult, onActiveChange]);
  function updateStatus(next: "off" | "connecting" | "listening" | "speaking") {
    setStatus(next);
    activityHandler.current?.(next !== "off");
  }
  function release() {
    generation.current++;
    socket.current?.close();
    socket.current = null;
    processor.current?.disconnect();
    processor.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    for (const source of playback.current) {
      try {
        source.stop();
      } catch {
        /* already ended */
      }
    }
    playback.current = [];
    void context.current?.close();
    context.current = null;
    playbackTime.current = 0;
  }
  useEffect(() => () => release(), []);
  function stop() {
    release();
    updateStatus("off");
  }
  function playAudio(base64: string) {
    const ctx = context.current;
    if (!ctx) return;
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    const buffer = ctx.createBuffer(1, Math.floor(bytes.length / 2), PCM_RATE);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < channel.length; i++)
      channel[i] = view.getInt16(i * 2, true) / 32768;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    const starts = Math.max(ctx.currentTime, playbackTime.current);
    playbackTime.current = starts + buffer.duration;
    playback.current.push(source);
    source.onended = () => {
      playback.current = playback.current.filter((item) => item !== source);
      if (
        !playback.current.length &&
        socket.current?.readyState === WebSocket.OPEN
      )
        updateStatus("listening");
    };
    source.start(starts);
    updateStatus("speaking");
  }
  async function start() {
    if (socket.current || context.current) return;
    setError("");
    setTranscript("");
    updateStatus("connecting");
    const current = ++generation.current;
    try {
      const ctx = new AudioContext({ sampleRate: PCM_RATE });
      context.current = ctx;
      await ctx.resume();
      const media = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      if (current !== generation.current) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = media;
      await ctx.audioWorklet.addModule("/luma-recorder.js");
      if (current !== generation.current) return;
      const ws = new WebSocket(
        `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/voice`,
      );
      socket.current = ws;
      ws.onopen = () => {
        if (current !== generation.current) return;
        const recorder = new AudioWorkletNode(ctx, "luma-recorder");
        processor.current = recorder;
        const source = ctx.createMediaStreamSource(media);
        source.connect(recorder);
        const silent = ctx.createGain();
        silent.gain.value = 0;
        recorder.connect(silent);
        silent.connect(ctx.destination);
        let chunks: Float32Array[] = [];
        let count = 0;
        recorder.port.onmessage = (event: MessageEvent<Float32Array>) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          if (ws.bufferedAmount > 256000) {
            setError(
              "The connection is too slow for live audio. Please reconnect or use text chat.",
            );
            stop();
            return;
          }
          chunks.push(event.data);
          count += event.data.length;
          if (count >= ctx.sampleRate / 10) {
            const merged = new Float32Array(count);
            let offset = 0;
            for (const chunk of chunks) {
              merged.set(chunk, offset);
              offset += chunk.length;
            }
            ws.send(
              JSON.stringify({
                type: "input_audio_buffer.append",
                audio: encodePCM(merged, ctx.sampleRate),
              }),
            );
            chunks = [];
            count = 0;
          }
        };
        updateStatus("listening");
      };
      ws.onmessage = (message) => {
        if (current !== generation.current) return;
        let event: VoiceEvent;
        try {
          event = JSON.parse(String(message.data)) as VoiceEvent;
        } catch {
          return;
        }
        if (event.type === "error") {
          setError(
            event.message ??
              event.error?.message ??
              "Voice is unavailable. Please try text chat.",
          );
          stop();
          return;
        }
        if (event.type === "luma.assistant.result" && event.result) {
          resultHandler.current(event.result);
          return;
        }
        if (
          (event.type === "response.output_audio.delta" ||
            event.type === "response.audio.delta") &&
          event.delta
        ) {
          playAudio(event.delta);
        }
        if (event.type === "input_audio_buffer.speech_started") {
          for (const source of playback.current) {
            try {
              source.stop();
            } catch {
              /* already stopped */
            }
          }
          playback.current = [];
          playbackTime.current = 0;
          setTranscript("");
          updateStatus("listening");
        }
        if (
          (event.type === "response.output_audio_transcript.delta" ||
            event.type === "response.audio_transcript.delta") &&
          event.delta
        )
          setTranscript((text) => text + event.delta);
        if (
          event.type ===
            "conversation.item.input_audio_transcription.completed" &&
          event.transcript
        )
          setTranscript(event.transcript);
      };
      ws.onerror = () => {
        if (current === generation.current) {
          setError(
            "Could not connect to live voice. Check the server connection and sign in again if your session expired.",
          );
          stop();
        }
      };
      ws.onclose = () => {
        if (current === generation.current) {
          setError(
            "The voice session ended. Start a new conversation when you’re ready.",
          );
          stop();
        }
      };
    } catch (cause) {
      if (current === generation.current) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not access your microphone.",
        );
        stop();
      }
    }
  }
  return (
    <div className={`realtime-voice ${status !== "off" ? "active" : ""}`}>
      <div className="voice-controls">
        <button
          type="button"
          className={`button ${status === "off" ? "secondary" : "dark"}`}
          onClick={() => (status === "off" ? void start() : stop())}
          aria-label={
            status === "off"
              ? "Start live voice conversation"
              : "End live voice conversation"
          }
        >
          {status === "off" ? (
            <Microphone size={18} />
          ) : status === "speaking" ? (
            <SpeakerHigh size={18} />
          ) : (
            <Waveform size={18} />
          )}{" "}
          {status === "off"
            ? "Talk with Luma"
            : status === "connecting"
              ? "Connecting…"
              : status === "speaking"
                ? "Luma is speaking"
                : "Listening"}
          {status !== "off" && <PhoneDisconnect size={18} />}
        </button>
        <span className="small muted">
          {status === "off"
            ? "Live voice · microphone required"
            : "Microphone on · tap to end"}
        </span>
      </div>
      {transcript && (
        <p className="voice-transcript" aria-live="polite">
          {transcript}
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <p className="small muted">
        Live audio is sent to the configured AI provider. Changes appear as
        approval cards below.
      </p>
    </div>
  );
}
