import { Fragment, useRef, useState, useSyncExternalStore } from "react";
import { DotsSix, PencilSimple, Plus, PushPin } from "@phosphor-icons/react";
import type { Sticker } from "./types";
import { noteHeight } from "./boardLayout";
const stackedQuery = "(max-width: 899px)";
function subscribeViewport(listener: () => void) {
  const query = window.matchMedia(stackedQuery);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}
const isStacked = () => window.matchMedia(stackedQuery).matches;
type Position = { x: number; y: number };
function FormattedNote({ content }: { content: string }) {
  return (
    <>
      {content.split("\n").map((line, lineIndex) => (
        <Fragment key={lineIndex}>
          {lineIndex > 0 && <br />}
          {line
            .split(/(\*\*[^*]+\*\*|_[^_]+_|`[^`]+`)/g)
            .map((part, index) =>
              part.startsWith("**") && part.endsWith("**") ? (
                <strong key={index}>{part.slice(2, -2)}</strong>
              ) : part.startsWith("_") && part.endsWith("_") ? (
                <em key={index}>{part.slice(1, -1)}</em>
              ) : part.startsWith("`") && part.endsWith("`") ? (
                <code key={index}>{part.slice(1, -1)}</code>
              ) : (
                <Fragment key={index}>{part}</Fragment>
              ),
            )}
        </Fragment>
      ))}
    </>
  );
}
export default function Board({
  notes,
  onEdit,
  onAdd,
  onMove,
  compact = false,
}: {
  notes: Sticker[];
  onEdit: (note: Sticker) => void;
  onAdd: () => void;
  onMove: (note: Sticker, x: number, y: number) => Promise<void>;
  compact?: boolean;
}) {
  const board = useRef<HTMLDivElement>(null);
  const stacked = useSyncExternalStore(subscribeViewport, isStacked);
  const [frontNote, setFrontNote] = useState<string | null>(null);
  const [positions, setPositions] = useState<Record<string, Position>>({});
  const positionsRef = useRef<Record<string, Position>>({});
  const [dragging, setDragging] = useState<string | null>(null);
  const [saving, setSaving] = useState<string[]>([]);
  const pending = useRef(new Set<string>());
  const drag = useRef<{
    id: string;
    pointerX: number;
    pointerY: number;
    x: number;
    y: number;
    maxX: number;
    maxY: number;
  } | null>(null);
  const [error, setError] = useState("");
  function moveLocally(id: string, position: Position) {
    positionsRef.current = { ...positionsRef.current, [id]: position };
    setPositions(positionsRef.current);
  }
  function clearPosition(id: string) {
    const next = { ...positionsRef.current };
    delete next[id];
    positionsRef.current = next;
    setPositions(next);
  }
  async function persist(note: Sticker, position: Position) {
    if (pending.current.has(note.id)) return;
    pending.current.add(note.id);
    setSaving([...pending.current]);
    setError("");
    moveLocally(note.id, position);
    try {
      await onMove(note, position.x, position.y);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save the note position.",
      );
    } finally {
      pending.current.delete(note.id);
      setSaving([...pending.current]);
      clearPosition(note.id);
    }
  }
  return (
    <section className={`board-section ${compact ? "compact" : ""}`}>
      <div className="section-heading">
        <h2>
          <PushPin size={20} /> Little things, big space
        </h2>
        <button className="text-button" onClick={onAdd}>
          <Plus size={16} /> Add note
        </button>
      </div>
      <p className="muted board-subtitle">
        A home for the thoughts you don’t want to lose. Use **bold**,
        _emphasis_, or `code` in your notes.
      </p>
      <div
        className="sticky-board"
        ref={board}
        style={
          !compact && !stacked
            ? {
                minHeight: Math.max(
                  560,
                  ...notes.map((note) => note.y + noteHeight(note) + 32),
                ),
              }
            : undefined
        }
      >
        {notes.length === 0 && (
          <button className="board-empty" onClick={onAdd}>
            <Plus size={28} />
            <span>Your next idea starts here. Add a note.</span>
          </button>
        )}
        {(compact ? notes.slice(0, 3) : notes).map((note, index) => {
          const position = positions[note.id] ?? { x: note.x, y: note.y };
          return (
            <article
              key={note.id}
              className={`sticky ${note.color}`}
              data-note-id={note.id}
              onFocusCapture={() => setFrontNote(note.id)}
              onPointerDownCapture={() => setFrontNote(note.id)}
              style={
                compact
                  ? { transform: `rotate(${note.rotation}deg)` }
                  : {
                      left: 0,
                      top: 0,
                      transform: `translate(${position.x}px, ${position.y}px) rotate(${note.rotation}deg)`,
                      zIndex:
                        dragging === note.id || frontNote === note.id
                          ? notes.length + 1
                          : index + 1,
                    }
              }
              aria-busy={saving.includes(note.id)}
            >
              <div className="sticky-top">
                <button
                  className="drag-handle"
                  aria-label={`Move note ${note.title}; use arrow keys`}
                  aria-disabled={compact || saving.includes(note.id)}
                  title="Drag to move. Or focus and use arrow keys."
                  onPointerDown={(e) => {
                    if (compact || pending.current.has(note.id)) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    const bounds = board.current!.getBoundingClientRect();
                    drag.current = {
                      id: note.id,
                      pointerX: e.clientX,
                      pointerY: e.clientY,
                      x: position.x,
                      y: position.y,
                      maxX: Math.max(0, bounds.width - 240),
                      maxY: Math.max(0, bounds.height - 220),
                    };
                    setDragging(note.id);
                  }}
                  onPointerMove={(e) => {
                    const d = drag.current;
                    if (!d || d.id !== note.id) return;
                    moveLocally(note.id, {
                      x: Math.max(
                        0,
                        Math.min(d.maxX, d.x + e.clientX - d.pointerX),
                      ),
                      y: Math.max(
                        0,
                        Math.min(d.maxY, d.y + e.clientY - d.pointerY),
                      ),
                    });
                  }}
                  onPointerCancel={() => {
                    drag.current = null;
                    setDragging(null);
                    clearPosition(note.id);
                  }}
                  onPointerUp={() => {
                    if (drag.current?.id !== note.id) return;
                    drag.current = null;
                    setDragging(null);
                    void persist(
                      note,
                      positionsRef.current[note.id] ?? position,
                    );
                  }}
                  onKeyDown={(e) => {
                    if (
                      compact ||
                      ![
                        "ArrowUp",
                        "ArrowDown",
                        "ArrowLeft",
                        "ArrowRight",
                      ].includes(e.key)
                    )
                      return;
                    e.preventDefault();
                    if (pending.current.has(note.id)) return;
                    const current = positionsRef.current[note.id] ?? position;
                    void persist(note, {
                      x: Math.max(
                        0,
                        Math.min(
                          Math.max(
                            0,
                            (board.current?.clientWidth ?? 800) - 240,
                          ),
                          current.x +
                            (e.key === "ArrowLeft"
                              ? -16
                              : e.key === "ArrowRight"
                                ? 16
                                : 0),
                        ),
                      ),
                      y: Math.max(
                        0,
                        Math.min(
                          Math.max(
                            0,
                            (board.current?.clientHeight ?? 600) - 220,
                          ),
                          current.y +
                            (e.key === "ArrowUp"
                              ? -16
                              : e.key === "ArrowDown"
                                ? 16
                                : 0),
                        ),
                      ),
                    });
                  }}
                >
                  <DotsSix size={20} />
                </button>
                <button
                  className="icon-button"
                  disabled={saving.includes(note.id)}
                  aria-label={`Edit note ${note.title}`}
                  onClick={() => onEdit(note)}
                >
                  <PencilSimple size={16} />
                </button>
              </div>
              <h3>{note.title}</h3>
              <p>
                <FormattedNote content={note.content} />
              </p>
              <span className="note-footer">
                {saving.includes(note.id)
                  ? "saving your note…"
                  : "a little note to self"}
              </span>
            </article>
          );
        })}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
