import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  X,
  Trash,
  TextB,
  TextItalic,
  Code,
  Smiley,
} from "@phosphor-icons/react";
import type { Collection, Item, Profile, Sticker } from "./types";
import { localDate, safeUrl } from "./api";
import BookCover from "./BookCover";
import NotePaper from "./NotePaper";
import EmojiPicker from "./EmojiPicker";
import ProfilePhotoEditor from "./ProfilePhotoEditor";
import { resolveColor } from "./colors";

type Field = {
  key: string;
  label: string;
  type?: string;
  options?: string[];
  min?: number;
  max?: number;
  optional?: boolean;
};
const fields: Record<Collection | "profile", Field[]> = {
  tasks: [
    { key: "title", label: "Task" },
    { key: "due_date", label: "Due date", type: "date", optional: true },
    { key: "priority", label: "Priority", options: ["low", "medium", "high"] },
    { key: "category", label: "Category" },
  ],
  events: [
    { key: "title", label: "Event" },
    { key: "start", label: "Starts", type: "datetime-local" },
    { key: "end", label: "Ends", type: "datetime-local" },
    { key: "color", label: "Color", type: "color" },
  ],
  habits: [
    { key: "title", label: "Habit" },
    { key: "color", label: "Color", type: "color" },
  ],
  books: [
    { key: "title", label: "Book title" },
    { key: "author", label: "Author" },
    { key: "pages", label: "Pages read", type: "number", min: 0 },
    { key: "total_pages", label: "Total pages", type: "number", min: 1 },
    {
      key: "status",
      label: "Reading status",
      options: ["reading", "finished", "wishlist"],
    },
    { key: "color", label: "Cover color", type: "color" },
    { key: "text_color", label: "Cover text color", type: "color" },
  ],
  measurements: [
    { key: "date", label: "Date", type: "date" },
    { key: "waist", label: "Waist (cm)", type: "number", min: 1 },
    { key: "hips", label: "Hips (cm)", type: "number", min: 1 },
    { key: "glutes", label: "Glutes (cm)", type: "number", min: 1 },
  ],
  workouts: [
    { key: "title", label: "Activity" },
    { key: "date", label: "Date", type: "date" },
    { key: "duration", label: "Duration (minutes)", type: "number", min: 1 },
  ],
  stickers: [
    { key: "title", label: "Title" },
    { key: "content", label: "Your thoughts", type: "textarea" },
    {
      key: "color",
      label: "Paper color",
      options: ["butter", "sage", "lavender", "peach", "blue"],
    },
    {
      key: "shape",
      label: "Note shape",
      options: ["rectangle", "rounded", "circle", "ticket"],
    },
    {
      key: "width",
      label: "Note width (px)",
      type: "number",
      min: 140,
      max: 360,
    },
  ],
  wishlist: [
    { key: "title", label: "Item" },
    { key: "query", label: "What should Luma look for?" },
    {
      key: "max_price",
      label: "Budget (EUR)",
      type: "number",
      min: 0,
      max: 10000000,
      optional: true,
    },
    { key: "category", label: "Category" },
    { key: "url", label: "Saved link", type: "url", optional: true },
    { key: "image_url", label: "Image URL", type: "url", optional: true },
  ],
  focus_sessions: [
    { key: "started_at", label: "Started", type: "datetime-local" },
    { key: "duration", label: "Duration (minutes)", type: "number", min: 1 },
  ],
  profile: [
    { key: "name", label: "Your name" },
    { key: "city", label: "Your city" },
    {
      key: "reading_goal",
      label: "Yearly reading goal",
      type: "number",
      min: 1,
    },
    {
      key: "weekly_workout_goal",
      label: "Weekly workout goal",
      type: "number",
      min: 0,
      max: 21,
    },
  ],
};
function defaults(): Record<Collection | "profile", Record<string, unknown>> {
  return {
    tasks: {
      title: "",
      completed: false,
      priority: "medium",
      due_date: localDate(),
      category: "Personal",
    },
    events: {
      title: "",
      start: new Date().toISOString(),
      end: new Date(Date.now() + 3600000).toISOString(),
      source: "local",
      color: "#a6b895",
    },
    habits: { title: "", color: "#a6b895", days: [] },
    books: {
      title: "",
      author: "",
      pages: 0,
      total_pages: 240,
      color: "#e4c8d7",
      text_color: "#292329",
      status: "reading",
    },
    measurements: { date: localDate(), waist: 70, hips: 94, glutes: 98 },
    workouts: { title: "", date: localDate(), duration: 30 },
    stickers: {
      title: "",
      content: "",
      color: "butter",
      x: 24,
      y: 24,
      rotation: -2,
      shape: "rectangle",
      width: 180,
    },
    wishlist: {
      title: "",
      query: "",
      max_price: null,
      category: "Home",
      url: "",
      image_url: "",
    },
    focus_sessions: {
      started_at: new Date().toISOString(),
      duration: 25,
      completed: true,
    },
    profile: { name: "", city: "", reading_goal: 12, weekly_workout_goal: 3 },
  };
}
const names: Record<Collection | "profile", string> = {
  tasks: "task",
  events: "event",
  habits: "habit",
  books: "book",
  measurements: "measurement",
  workouts: "workout",
  stickers: "note",
  wishlist: "wish",
  focus_sessions: "focus session",
  profile: "profile",
};
function inputDate(value: unknown) {
  const d = new Date(String(value));
  return Number.isNaN(d.getTime())
    ? ""
    : `${localDate(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((offset) => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
function contrastRatio(background: string, foreground: string): number {
  const a = relativeLuminance(background);
  const b = relativeLuminance(foreground);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
export interface EditorRequest {
  collection: Collection | "profile";
  item?: Item | Profile;
  initialValues?: Record<string, unknown>;
}
export default function Editor({
  request,
  onClose,
  onSave,
  onDelete,
}: {
  request: EditorRequest;
  onClose: () => void;
  onSave: (data: Record<string, unknown>, key: string) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const noteInput = useRef<HTMLTextAreaElement>(null);
  const emojiCaret = useRef<number | null>(null);
  const mutationKey = useRef(crypto.randomUUID());
  const [values, setValues] = useState<Record<string, unknown>>(() => ({
    ...defaults()[request.collection],
    ...request.initialValues,
    ...request.item,
    ...(request.item &&
    "color" in request.item &&
    request.collection !== "stickers"
      ? { color: resolveColor(request.item.color) }
      : {}),
    ...(request.collection === "books"
      ? {
          text_color:
            request.item &&
            "text_color" in request.item &&
            typeof request.item.text_color === "string" &&
            /^#[0-9a-f]{6}$/i.test(request.item.text_color)
              ? request.item.text_color
              : "#292329",
        }
      : {}),
  }));
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiTone, setEmojiTone] = useState("default");
  const [emojiQuery, setEmojiQuery] = useState("");
  const [emojiCategory, setEmojiCategory] = useState("all");
  useLayoutEffect(() => {
    const textarea = noteInput.current;
    const caret = emojiCaret.current;
    if (textarea && caret !== null) {
      textarea.focus();
      textarea.setSelectionRange(caret, caret);
      emojiCaret.current = null;
    }
  }, [values]);
  useEffect(() => {
    dialog.current?.showModal();
    const node = dialog.current;
    return () => node?.close();
  }, []);
  async function submit() {
    setBusy(true);
    setError("");
    try {
      const data = { ...values };
      delete data.id;
      if (request.collection === "tasks" && !data.due_date)
        data.due_date = null;
      if (request.collection === "wishlist") {
        if (data.max_price === "" || data.max_price == null)
          data.max_price = null;
        for (const field of ["url", "image_url"]) {
          const value = String(data[field] ?? "").trim();
          if (value) {
            const resolved = safeUrl(value);
            if (
              !resolved ||
              new URL(resolved).username ||
              new URL(resolved).password ||
              Array.from(value).some(
                (character) =>
                  character.charCodeAt(0) <= 32 ||
                  character === "\\" ||
                  character.charCodeAt(0) === 127,
              )
            )
              throw new Error(
                "Saved links and images must use an HTTP or HTTPS address without embedded credentials.",
              );
          }
          data[field] = value;
        }
      }
      if (
        request.collection === "books" &&
        Number(data.pages) > Number(data.total_pages)
      )
        throw new Error("Pages read cannot exceed the total page count.");
      if (
        request.collection === "events" &&
        new Date(String(data.end)) <= new Date(String(data.start))
      )
        throw new Error("The event must end after it starts.");
      await onSave(data, mutationKey.current);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  }
  function formatSelection(marker: string) {
    const textarea = noteInput.current;
    if (!textarea) return;
    const text = String(values.content ?? "");
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = text.slice(start, end) || "text";
    setValues((current) => ({
      ...current,
      content:
        text.slice(0, start) + marker + selected + marker + text.slice(end),
    }));
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(
        start + marker.length,
        start + marker.length + selected.length,
      );
    });
  }
  function insertEmoji(emoji: string) {
    const textarea = noteInput.current;
    if (!textarea || busy) return;
    const text = String(values.content ?? "");
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    emojiCaret.current = start + emoji.length;
    setValues((current) => ({
      ...current,
      content: text.slice(0, start) + emoji + text.slice(end),
    }));
    setEmojiOpen(false);
  }
  const previewNote: Sticker = {
    id: "preview",
    title: String(values.title || "A note to yourself"),
    content: String(values.content || "Your thoughts will appear here."),
    color: (values.color ?? "butter") as Sticker["color"],
    shape: (values.shape ?? "rectangle") as Sticker["shape"],
    width: Math.max(140, Math.min(360, Number(values.width) || 180)),
    x: 0,
    y: 0,
    rotation: 0,
  };
  const coverColor = resolveColor(values.color);
  const coverTextColor = /^#[0-9a-f]{6}$/i.test(String(values.text_color))
    ? String(values.text_color)
    : "#292329";
  const coverContrast = contrastRatio(coverColor, coverTextColor);
  const suggestedTextColor =
    contrastRatio(coverColor, "#ffffff") > contrastRatio(coverColor, "#000000")
      ? "#ffffff"
      : "#000000";
  return (
    <dialog
      ref={dialog}
      className="editor"
      aria-labelledby="editor-title"
      onCancel={(event) => {
        if (emojiOpen) {
          event.preventDefault();
          setEmojiOpen(false);
          noteInput.current?.focus();
        } else if (busy) event.preventDefault();
        else onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            (event.metaKey || event.ctrlKey) &&
            !event.nativeEvent.isComposing &&
            !event.defaultPrevented
          ) {
            event.preventDefault();
            if (
              !busy &&
              !photoBusy &&
              !confirmDelete &&
              !emojiOpen &&
              !event.repeat
            )
              event.currentTarget.requestSubmit();
          }
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && !photoBusy) void submit();
        }}
      >
        <header>
          <div>
            <span className="eyebrow">A little intention</span>
            <h2 id="editor-title">
              {request.item ? "Edit" : "New"} {names[request.collection]}
            </h2>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Close editor"
            disabled={busy}
            onClick={onClose}
          >
            <X size={22} />
          </button>
        </header>
        <div
          className={`editor-body ${request.collection === "books" || request.collection === "stickers" ? "with-preview" : ""}`}
        >
          <div className="form-fields">
            {request.collection === "profile" && (
              <ProfilePhotoEditor
                name={String(values.name ?? "")}
                photo={typeof values.photo === "string" ? values.photo : null}
                disabled={busy}
                onBusyChange={setPhotoBusy}
                onChange={(photo) =>
                  setValues((current) => ({ ...current, photo }))
                }
              />
            )}
            {fields[request.collection].map((field) => (
              <div className="form-field" key={field.key}>
                <label htmlFor={`editor-field-${field.key}`}>
                  {field.label}
                  {field.optional && (
                    <span className="field-optional" aria-hidden="true">
                      {" "}
                      (optional)
                    </span>
                  )}
                </label>
                {field.options ? (
                  <select
                    id={`editor-field-${field.key}`}
                    disabled={busy}
                    value={String(values[field.key] ?? "")}
                    onChange={(event) =>
                      setValues({ ...values, [field.key]: event.target.value })
                    }
                  >
                    {field.options.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                ) : field.type === "textarea" ? (
                  <>
                    {request.collection === "stickers" && (
                      <div
                        className="format-toolbar"
                        role="group"
                        aria-label="Note text formatting"
                      >
                        {[
                          { label: "Bold", marker: "**", Icon: TextB },
                          { label: "Italic", marker: "_", Icon: TextItalic },
                          { label: "Code", marker: "`", Icon: Code },
                        ].map(({ label, marker, Icon }) => (
                          <button
                            key={label}
                            type="button"
                            disabled={busy}
                            onPointerDown={(event) => event.preventDefault()}
                            onClick={() => formatSelection(marker)}
                          >
                            <Icon size={16} />
                            {label}
                          </button>
                        ))}
                        <button
                          type="button"
                          disabled={busy}
                          aria-expanded={emojiOpen}
                          aria-controls="note-emoji-picker"
                          onPointerDown={(event) => event.preventDefault()}
                          onClick={() => setEmojiOpen((open) => !open)}
                        >
                          <Smiley size={16} /> Emojis
                        </button>
                        {emojiOpen && (
                          <EmojiPicker
                            tone={emojiTone}
                            onToneChange={setEmojiTone}
                            query={emojiQuery}
                            onQueryChange={setEmojiQuery}
                            category={emojiCategory}
                            onCategoryChange={setEmojiCategory}
                            disabled={busy}
                            onSelect={insertEmoji}
                            onClose={() => {
                              setEmojiOpen(false);
                              noteInput.current?.focus();
                            }}
                          />
                        )}
                      </div>
                    )}
                    <textarea
                      id={`editor-field-${field.key}`}
                      ref={
                        request.collection === "stickers"
                          ? noteInput
                          : undefined
                      }
                      rows={5}
                      required
                      disabled={busy}
                      value={String(values[field.key] ?? "")}
                      onChange={(event) =>
                        setValues({
                          ...values,
                          [field.key]: event.target.value,
                        })
                      }
                    />
                  </>
                ) : (
                  <input
                    id={`editor-field-${field.key}`}
                    autoFocus={field === fields[request.collection][0]}
                    required={!field.optional}
                    disabled={busy}
                    type={field.type ?? "text"}
                    min={field.min}
                    max={field.max}
                    step={
                      field.type === "number"
                        ? ["waist", "hips", "glutes", "max_price"].includes(
                            field.key,
                          )
                          ? "any"
                          : 1
                        : undefined
                    }
                    value={
                      field.type === "datetime-local"
                        ? inputDate(values[field.key])
                        : String(values[field.key] ?? "")
                    }
                    onChange={(event) =>
                      setValues({
                        ...values,
                        [field.key]:
                          field.type === "number"
                            ? event.target.value === ""
                              ? ""
                              : Number(event.target.value)
                            : field.type === "datetime-local"
                              ? event.target.value
                                ? new Date(event.target.value).toISOString()
                                : ""
                              : event.target.value,
                      })
                    }
                  />
                )}
              </div>
            ))}
          </div>
          {request.collection === "books" && (
            <section
              className="editor-preview book-preview"
              aria-label="Book cover preview"
            >
              <span className="editor-preview-label">
                Your cover, as it will appear
              </span>
              <BookCover
                book={{
                  title: String(values.title ?? ""),
                  author: String(values.author ?? ""),
                  color: coverColor,
                  text_color: coverTextColor,
                }}
              />
              <div className="cover-contrast" aria-live="polite">
                {coverContrast < 4.5 && (
                  <>
                    <p>
                      This text may be hard to read ({coverContrast.toFixed(2)}
                      :1 contrast; aim for at least 4.5:1).
                    </p>
                    <button
                      type="button"
                      className="button secondary"
                      disabled={busy}
                      onClick={() =>
                        setValues((current) => ({
                          ...current,
                          text_color: suggestedTextColor,
                        }))
                      }
                    >
                      {suggestedTextColor === "#ffffff"
                        ? "Use light text"
                        : "Use dark text"}
                    </button>
                  </>
                )}
              </div>
            </section>
          )}
          {request.collection === "stickers" && (
            <section className="editor-preview">
              <span className="editor-preview-label">
                Your note, as it will appear
              </span>
              <div className="note-preview" inert aria-hidden="true">
                <NotePaper
                  note={previewNote}
                  style={{ position: "relative", transform: "none" }}
                />
              </div>
            </section>
          )}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {confirmDelete && (
          <div className="delete-confirm">
            <p>
              Delete this {names[request.collection]}? This cannot be undone.
            </p>
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onDelete?.();
                  onClose();
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "Could not delete.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              Yes, delete
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => setConfirmDelete(false)}
            >
              Keep it
            </button>
          </div>
        )}
        <footer>
          {onDelete && (
            <button
              type="button"
              className="icon-button danger-text"
              disabled={busy}
              aria-label={`Delete ${names[request.collection]}`}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash size={20} />
            </button>
          )}
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="button primary"
            disabled={busy || photoBusy}
            aria-keyshortcuts="Meta+Enter Control+Enter"
            title="Save changes (⌘Enter / Ctrl+Enter)"
          >
            {busy ? "Saving…" : "Save changes"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
