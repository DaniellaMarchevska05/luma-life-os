import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import NotePaper from "./NotePaper";
import { NOTE_WIDTH, renderedNoteSize } from "./boardLayout";
import type { NoteSize } from "./boardLayout";
import type { Sticker } from "./types";

/** Render the shared paper at canvas width; never insert raw user HTML. */
export async function measureNotes(
  notes: Sticker[],
): Promise<Map<string, NoteSize>> {
  const host = document.createElement("div");
  host.className = "board-section";
  host.inert = true;
  host.setAttribute("aria-hidden", "true");
  Object.assign(host.style, {
    position: "fixed",
    left: "-100000px",
    top: "0",
    width: "800px",
    visibility: "hidden",
    pointerEvents: "none",
  });
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() =>
      root.render(
        <div
          className="sticky-board"
          style={{ height: "auto", overflow: "visible" }}
        >
          {notes.map((note) => (
            <NotePaper
              key={note.id}
              note={note}
              style={{
                width: note.width ?? NOTE_WIDTH,
                maxWidth: "none",
                position: "relative",
                left: 0,
                top: 0,
                transform: "none",
                flexShrink: 0,
              }}
            />
          ))}
        </div>,
      ),
    );
    // Force style/layout first so newly used font faces join the ready promise.
    host.getBoundingClientRect();
    await document.fonts.ready;
    const result = new Map<string, NoteSize>();
    host.querySelectorAll<HTMLElement>("[data-note-id]").forEach((element) => {
      const size = renderedNoteSize(element);
      if (!Number.isFinite(size.height) || size.height <= 0)
        throw new Error("Could not measure your note. Please try again.");
      result.set(element.dataset.noteId!, size);
    });
    return result;
  } finally {
    root.unmount();
    host.remove();
  }
}
