import { useEffect, useRef, useState } from "react";
import { Plus, Minus, PushPin, ArrowsOutSimple } from "@phosphor-icons/react";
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
  const viewport = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState(800);
  const [zoom, setZoom] = useState(1);
  const [sizes, setSizes] = useState<Record<string, NoteSize>>({});
  const [frontNote, setFrontNote] = useState<string | null>(null);
  const [positions, setPositions] = useState<Record<string, NotePosition>>({});
  const positionsRef = useRef<Record<string, NotePosition>>({});
  const previousIds = useRef<Set<string> | null>(null);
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
        scrollX: number;
        scrollY: number;
      } & ReturnType<typeof noteMovementBounds>)
    | null
  >(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const observer = new ResizeObserver(() =>
      setViewportWidth(node.clientWidth),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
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
  }, [notes]);
  useEffect(() => {
    const added = previousIds.current
      ? notes.find((note) => !previousIds.current!.has(note.id))
      : undefined;
    previousIds.current = new Set(notes.map((note) => note.id));
    if (added && viewport.current) {
      viewport.current.scrollTo({
        left: Math.max(0, added.x * zoom - 24),
        top: Math.max(0, added.y * zoom - 24),
      });
    }
  }, [notes, zoom]);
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
  const footprints = notes.map((note) =>
    noteBounds({
      ...note,
      ...(positions[note.id] ?? {}),
      ...(sizes[note.id] ?? { width: note.width ?? NOTE_WIDTH, height: 180 }),
    }),
  );
  const canvasWidth = Math.max(
    800,
    viewportWidth / zoom,
    ...footprints.map((rect) => rect.right + 200),
  );
  const canvasHeight = Math.max(
    520,
    ...footprints.map((rect) => rect.bottom + 160),
  );
  function movementBounds(element: HTMLElement, note: Sticker) {
    return noteMovementBounds(
      { width: canvasWidth + 200, height: canvasHeight + 200 },
      renderedNoteSize(element.closest<HTMLElement>("[data-note-id]")!),
      note.rotation,
    );
  }
  function locate(id: string) {
    const note = notes.find((item) => item.id === id);
    if (!note) return;
    setFrontNote(id);
    viewport.current?.scrollTo({
      left: Math.max(0, note.x * zoom - 24),
      top: Math.max(0, note.y * zoom - 24),
      behavior: "instant",
    });
  }
  return (
    <section className={`board-section ${compact ? "board-preview" : ""}`} aria-label="Thought board">
      <div className="section-heading">
        <h2>
          <PushPin size={20} /> Little things, big space
        </h2>
        <button className="text-button" onClick={onAdd}>
          <Plus size={16} /> Add note
        </button>
      </div>
      <div className="board-toolbar">
        <span className="board-count">
          {notes.length} {notes.length === 1 ? "note" : "notes"} · drag the
          dotted handle to arrange
        </span>
        <div className="board-tools">
          <select
            aria-label="Find a note"
            value=""
            onChange={(e) => locate(e.target.value)}
          >
            <option value="">Find a note…</option>
            {notes.map((note) => (
              <option key={note.id} value={note.id}>
                {note.title}
              </option>
            ))}
          </select>
          <button
            className="icon-button"
            aria-label="Zoom out board"
            disabled={zoom <= 0.5}
            onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
          >
            <Minus size={16} />
          </button>
          <output aria-label="Board zoom">{Math.round(zoom * 100)}%</output>
          <button
            className="icon-button"
            aria-label="Zoom in board"
            disabled={zoom >= 1.25}
            onClick={() => setZoom((z) => Math.min(1.25, z + 0.25))}
          >
            <Plus size={16} />
          </button>
          <button
            className="icon-button"
            aria-label="Fit all notes"
            onClick={() => {
              const width = Math.max(
                400,
                ...footprints.map((r) => r.right + NOTE_GAP),
              );
              const height = Math.max(
                300,
                ...footprints.map((r) => r.bottom + NOTE_GAP),
              );
              setZoom(
                Math.min(
                  1,
                  Math.max(
                    0.01,
                    Math.min(
                      viewportWidth / width,
                      (viewport.current?.clientHeight ?? 520) / height,
                    ),
                  ),
                ),
              );
              viewport.current?.scrollTo(0, 0);
            }}
          >
            <ArrowsOutSimple size={16} />
          </button>
        </div>
      </div>
      <div
        className="board-viewport"
        ref={viewport}
        tabIndex={0}
        role="region"
        aria-label="Scrollable note canvas"
      >
        <div
          className="board-plane"
          style={{ width: canvasWidth * zoom, height: canvasHeight * zoom }}
        >
          <div
            className="sticky-board"
            ref={board}
            style={{
              width: canvasWidth,
              height: canvasHeight,
              transform: `scale(${zoom})`,
              transformOrigin: "top left",
            }}
          >
            {notes.length === 0 && (
              <button className="board-empty" onClick={onAdd}>
                <Plus size={28} />
                <span>Your next idea starts here. Add a note.</span>
              </button>
            )}
            {notes.map((note, index) => {
              const position = positions[note.id] ?? { x: note.x, y: note.y };
              return (
                <NotePaper
                  key={note.id}
                  note={note}
                  saving={saving.includes(note.id)}
                  onFocusCapture={() => setFrontNote(note.id)}
                  onPointerDownCapture={() => setFrontNote(note.id)}
                  style={{
                    left: 0,
                    top: 0,
                    transform: `translate(${position.x}px, ${position.y}px) rotate(${note.rotation}deg)`,
                    zIndex:
                      dragging === note.id || frontNote === note.id
                        ? notes.length + 1
                        : index + 1,
                  }}
                  moveProps={{
                    "aria-disabled": saving.includes(note.id),
                    onPointerDown: (e) => {
                      if (pending.current.has(note.id)) return;
                      e.preventDefault();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      drag.current = {
                        id: note.id,
                        pointerX: e.clientX,
                        pointerY: e.clientY,
                        x: position.x,
                        y: position.y,
                        scrollX: viewport.current?.scrollLeft ?? 0,
                        scrollY: viewport.current?.scrollTop ?? 0,
                        ...movementBounds(e.currentTarget, note),
                      };
                      setDragging(note.id);
                    },
                    onPointerMove: (e) => {
                      const d = drag.current;
                      if (!d || d.id !== note.id) return;
                      const v = viewport.current!;
                      const edge = v.getBoundingClientRect();
                      if (e.clientX > edge.right - 24) v.scrollLeft += 12;
                      else if (e.clientX < edge.left + 24) v.scrollLeft -= 12;
                      if (e.clientY > edge.bottom - 24) v.scrollTop += 12;
                      else if (e.clientY < edge.top + 24) v.scrollTop -= 12;
                      moveLocally(note.id, {
                        x: Math.max(
                          d.minX,
                          Math.min(
                            d.maxX,
                            d.x +
                              (e.clientX -
                                d.pointerX +
                                v.scrollLeft -
                                d.scrollX) /
                                zoom,
                          ),
                        ),
                        y: Math.max(
                          d.minY,
                          Math.min(
                            d.maxY,
                            d.y +
                              (e.clientY -
                                d.pointerY +
                                v.scrollTop -
                                d.scrollY) /
                                zoom,
                          ),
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
                      void persist(
                        note,
                        positionsRef.current[note.id] ?? position,
                      );
                    },
                    onKeyDown: (e) => {
                      if (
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
                      const step = e.shiftKey ? 32 : 16;
                      void persist(note, {
                        x: Math.max(
                          bounds.minX,
                          Math.min(
                            bounds.maxX,
                            current.x +
                              (e.key === "ArrowLeft"
                                ? -step
                                : e.key === "ArrowRight"
                                  ? step
                                  : 0),
                          ),
                        ),
                        y: Math.max(
                          bounds.minY,
                          Math.min(
                            bounds.maxY,
                            current.y +
                              (e.key === "ArrowUp"
                                ? -step
                                : e.key === "ArrowDown"
                                  ? step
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
        </div>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
