import { useEffect, useRef, useState } from "react";
import { X, Trash } from "@phosphor-icons/react";
import type { Collection, Item, Profile } from "./types";
import { localDate } from "./api";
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
  ],
  wishlist: [
    { key: "title", label: "Item" },
    { key: "query", label: "What should Luma look for?" },
    { key: "max_price", label: "Budget (EUR)", type: "number", min: 0 },
    { key: "category", label: "Category" },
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
      color: "#afc3ac",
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
    },
    wishlist: { title: "", query: "", max_price: 100, category: "Home" },
    focus_sessions: {
      started_at: new Date().toISOString(),
      duration: 25,
      completed: true,
    },
    profile: { name: "", city: "", reading_goal: 12 },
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
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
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
  return (
    <dialog
      ref={dialog}
      className="editor"
      aria-labelledby="editor-title"
      onCancel={(event) => {
        if (busy) event.preventDefault();
        else onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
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
        <div className="form-fields">
          {fields[request.collection].map((field) => (
            <label key={field.key}>
              {field.label}
              {field.options ? (
                <select
                  value={String(values[field.key] ?? "")}
                  onChange={(e) =>
                    setValues({ ...values, [field.key]: e.target.value })
                  }
                >
                  {field.options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : field.type === "textarea" ? (
                <textarea
                  rows={5}
                  required
                  value={String(values[field.key] ?? "")}
                  onChange={(e) =>
                    setValues({ ...values, [field.key]: e.target.value })
                  }
                />
              ) : (
                <input
                  autoFocus={field === fields[request.collection][0]}
                  required={!field.optional}
                  type={field.type ?? "text"}
                  min={field.min}
                  max={field.max}
                  step={field.type === "number" ? "any" : undefined}
                  value={
                    field.type === "datetime-local"
                      ? inputDate(values[field.key])
                      : String(values[field.key] ?? "")
                  }
                  onChange={(e) =>
                    setValues({
                      ...values,
                      [field.key]:
                        field.type === "number"
                          ? Number(e.target.value)
                          : field.type === "datetime-local"
                            ? e.target.value
                              ? new Date(e.target.value).toISOString()
                              : ""
                            : e.target.value,
                    })
                  }
                />
              )}
            </label>
          ))}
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
          <button className="button primary" disabled={busy}>
            {busy ? "Saving…" : "Save changes"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
