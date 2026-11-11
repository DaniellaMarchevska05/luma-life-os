import { Fragment } from "react";
import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  CSSProperties,
} from "react";
import { DotsSix, PencilSimple } from "@phosphor-icons/react";
import type { Sticker } from "./types";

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
/** The visible board and offscreen measurement use exactly the same paper. */
export default function NotePaper({
  note,
  saving = false,
  moveProps,
  editProps,
  ...articleProps
}: {
  note: Pick<Sticker, "id" | "title" | "content" | "color"> &
    Partial<Pick<Sticker, "shape" | "width">>;
  saving?: boolean;
  moveProps?: ButtonHTMLAttributes<HTMLButtonElement>;
  editProps?: ButtonHTMLAttributes<HTMLButtonElement>;
} & HTMLAttributes<HTMLElement>) {
  return (
    <article
      {...articleProps}
      className={`sticky ${note.color} shape-${note.shape ?? "rectangle"}`}
      style={
        {
          "--note-width": `${note.width ?? 180}px`,
          ...articleProps.style,
        } as CSSProperties
      }
      data-note-shape={note.shape ?? "rectangle"}
      data-note-id={note.id}
      aria-busy={saving}
    >
      <div className="sticky-top">
        <button
          className="drag-handle"
          aria-label={`Move note ${note.title}; use arrow keys`}
          title="Drag to move. Or focus and use arrow keys."
          {...moveProps}
        >
          <DotsSix size={20} />
        </button>
        <button
          className="icon-button"
          aria-label={`Edit note ${note.title}`}
          disabled={saving}
          {...editProps}
        >
          <PencilSimple size={16} />
        </button>
      </div>
      <h3>{note.title}</h3>
      <p className="note-content">
        <FormattedNote content={note.content} />
      </p>
      <span className="note-footer">
        {saving ? "saving your note…" : "a little note to self"}
      </span>
    </article>
  );
}
