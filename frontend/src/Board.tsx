import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Plus, PushPin } from "@phosphor-icons/react";
import type { Sticker } from "./types";
import NotePaper from "./NotePaper";
import {
  NOTE_GAP,
  NOTE_WIDTH,
  noteBounds,
  noteMovementBounds,
  renderedNoteSize,
} from "./boardLayout";
import type { NotePosition, NoteSize } from "./boardLayout";

const stackedQuery = "(max-width: 899px)";
function subscribeViewport(listener: () => void) {
  const query = window.matchMedia(stackedQuery);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}
const isStacked = () => window.matchMedia(stackedQuery).matches;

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
  const [sizes, setSizes] = useState<Record<string, NoteSize>>({});
  const [frontNote, setFrontNote] = useState<string | null>(null);
  const [positions, setPositions] = useState<Record<string, NotePosition>>({});
  const positionsRef = useRef<Record<string, NotePosition>>({});
  const [dragging, setDragging] = useState<string | null>(null);
  const [saving, setSaving] = useState<string[]>([]);
  const pending = useRef(new Set<string>());
  const drag = useRef<
    | ({
        id: string;
        pointerX: number;
        pointerY: number;
        x: number;
        y: number;
      } & ReturnType<typeof noteMovementBounds>)
    | null
  >(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const canvas = board.current;
    if (!canvas) return;
    let active = true;
    const measure = () => {
      if (!active) return;
      const next: Record<string, NoteSize> = {};
      canvas
        .querySelectorAll<HTMLElement>("[data-note-id]")
        .forEach((element) => {
          if (element.getClientRects().length)
            next[element.dataset.noteId!] = renderedNoteSize(element);
        });
      setSizes((previous) =>
        Object.keys(previous).length === Object.keys(next).length &&
        Object.entries(next).every(
          ([id, size]) =>
            previous[id]?.width === size.width &&
            previous[id]?.height === size.height,
        )
          ? previous
          : next,
      );
    };
    const observer = new ResizeObserver(measure);
    canvas
      .querySelectorAll<HTMLElement>("[data-note-id]")
      .forEach((element) => observer.observe(element));
    void document.fonts.ready.then(measure);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [notes, compact, stacked]);

  function moveLocally(id: string, position: NotePosition) {
    positionsRef.current = { ...positionsRef.current, [id]: position };
    setPositions(positionsRef.current);
  }
  function clearPosition(id: string) {
    const next = { ...positionsRef.current };
    delete next[id];
    positionsRef.current = next;
    setPositions(next);
  }
  async function persist(note: Sticker, position: NotePosition) {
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
  function movementBounds(element: HTMLElement, note: Sticker) {
    const canvas = board.current!;
    const paper = element.closest<HTMLElement>("[data-note-id]")!;
    return noteMovementBounds(
      { width: canvas.clientWidth, height: canvas.clientHeight },
      renderedNoteSize(paper),
      note.rotation,
    );
  }
  const canvasHeight = Math.max(
    560,
    ...notes.map(
      (note) =>
        noteBounds({
          ...note,
          ...(positions[note.id] ?? {}),
          ...(sizes[note.id] ?? { width: NOTE_WIDTH, height: 0 }),
        }).bottom + NOTE_GAP,
    ),
  );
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
            ? { minHeight: canvasHeight, overflow: "auto" }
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
            <NotePaper
              key={note.id}
              note={note}
              saving={saving.includes(note.id)}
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
              moveProps={{
                "aria-disabled": compact || stacked || saving.includes(note.id),
                onPointerDown: (e) => {
                  if (compact || stacked || pending.current.has(note.id))
                    return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = {
                    id: note.id,
                    pointerX: e.clientX,
                    pointerY: e.clientY,
                    x: position.x,
                    y: position.y,
                    ...movementBounds(e.currentTarget, note),
                  };
                  setDragging(note.id);
                },
                onPointerMove: (e) => {
                  const d = drag.current;
                  if (!d || d.id !== note.id) return;
                  moveLocally(note.id, {
                    x: Math.max(
                      d.minX,
                      Math.min(d.maxX, d.x + e.clientX - d.pointerX),
                    ),
                    y: Math.max(
                      d.minY,
                      Math.min(d.maxY, d.y + e.clientY - d.pointerY),
                    ),
                  });
                },
                onPointerCancel: () => {
                  drag.current = null;
                  setDragging(null);
                  clearPosition(note.id);
                },
                onPointerUp: () => {
                  if (drag.current?.id !== note.id) return;
                  drag.current = null;
                  setDragging(null);
                  void persist(note, positionsRef.current[note.id] ?? position);
                },
                onKeyDown: (e) => {
                  if (
                    compact ||
                    stacked ||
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
                  const bounds = movementBounds(e.currentTarget, note);
                  void persist(note, {
                    x: Math.max(
                      bounds.minX,
                      Math.min(
                        bounds.maxX,
                        current.x +
                          (e.key === "ArrowLeft"
                            ? -16
                            : e.key === "ArrowRight"
                              ? 16
                              : 0),
                      ),
                    ),
                    y: Math.max(
                      bounds.minY,
                      Math.min(
                        bounds.maxY,
                        current.y +
                          (e.key === "ArrowUp"
                            ? -16
                            : e.key === "ArrowDown"
                              ? 16
                              : 0),
                      ),
                    ),
                  });
                },
              }}
              editProps={{ onClick: () => onEdit(note) }}
            />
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
