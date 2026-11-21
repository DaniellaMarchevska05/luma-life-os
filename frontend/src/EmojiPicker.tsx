import { useEffect, useRef, useState } from "react";
import type { CompactEmoji } from "emojibase";
import emojiDataUrl from "emojibase-data/en/compact.json?url";

type Choice = {
  unicode: string;
  label: string;
  id: string;
  group: number;
  variant: boolean;
  hasVariants: boolean;
  tone: string;
  search: string;
};
const categories = [
  [0, "Faces & hearts"],
  [1, "People & body"],
  [3, "Animals & nature"],
  [4, "Food & drink"],
  [5, "Travel & places"],
  [6, "Activities"],
  [7, "Objects"],
  [8, "Symbols"],
  [9, "Flags"],
] as const;
const tones = ["Light", "Medium-light", "Medium", "Medium-dark", "Dark"];
const pageSize = 80;
const normalize = (value: string) =>
  value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");

function choicesFrom(data: CompactEmoji[]): Choice[] {
  return data
    .filter((emoji) => emoji.group !== undefined && emoji.group !== 2)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .flatMap((emoji) =>
      [emoji, ...(emoji.skins ?? [])].map((item, index) => {
        const modifiers = [
          ...new Set(
            item.hexcode.split("-").filter((part) => /^1F3F[B-F]$/.test(part)),
          ),
        ];
        return {
          unicode: item.unicode,
          label: item.label,
          id: item.hexcode,
          group: emoji.group!,
          variant: index > 0,
          hasVariants: Boolean(emoji.skins?.length),
          tone:
            modifiers.length === 1
              ? String(parseInt(modifiers[0], 16) - 0x1f3fa)
              : "mixed",
          search: normalize(
            [item.label, item.unicode, ...(emoji.tags ?? [])].join(" "),
          ),
        };
      }),
    );
}

export default function EmojiPicker({
  disabled,
  tone,
  onToneChange,
  query,
  onQueryChange,
  category,
  onCategoryChange,
  onSelect,
  onClose,
}: {
  disabled: boolean;
  tone: string;
  onToneChange: (tone: string) => void;
  query: string;
  onQueryChange: (query: string) => void;
  category: string;
  onCategoryChange: (category: string) => void;
  onSelect: (emoji: string) => void;
  onClose: () => void;
}) {
  const [choices, setChoices] = useState<Choice[]>([]);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    void fetch(emojiDataUrl, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Emoji data unavailable");
        const data: CompactEmoji[] = await response.json();
        if (alive) setChoices(choicesFrom(data));
      })
      .catch(() => {
        if (alive) setError(true);
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [attempt]);
  const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
  const filtered = choices.filter(
    (item) =>
      (category === "all" || item.group === Number(category)) &&
      (tone === "all" ||
        (tone === "default"
          ? !item.variant
          : (!item.variant && !item.hasVariants) || item.tone === tone)) &&
      words.every((word) => item.search.includes(word)),
  );
  const visible = filtered.slice(page * pageSize, (page + 1) * pageSize);
  function resetPage() {
    setPage(0);
    grid.current?.scrollTo(0, 0);
  }
  return (
    <div
      id="note-emoji-picker"
      className="note-emoji-picker"
      role="group"
      aria-label="Choose an emoji"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <label htmlFor="note-emoji-search">Search emojis</label>
      <input
        ref={searchInput}
        id="note-emoji-search"
        type="search"
        placeholder="Try coffee, cat, heart…"
        autoComplete="off"
        autoFocus
        disabled={disabled}
        value={query}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
        }}
        onChange={(event) => {
          onQueryChange(event.target.value);
          resetPage();
        }}
      />
      <div className="emoji-picker-filters">
        <label>
          Category
          <select
            disabled={disabled}
            value={category}
            onChange={(event) => {
              onCategoryChange(event.target.value);
              resetPage();
            }}
          >
            <option value="all">All categories</option>
            {categories.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Skin tone
          <select
            disabled={disabled}
            value={tone}
            onChange={(event) => {
              onToneChange(event.target.value);
              resetPage();
            }}
          >
            <option value="default">Default</option>
            {tones.map((label, index) => (
              <option key={label} value={index + 1}>
                {label}
              </option>
            ))}
            <option value="all">All tones & combinations</option>
          </select>
        </label>
      </div>
      {(query !== "" || category !== "all" || tone !== "default") && (
        <button
          type="button"
          className="emoji-picker-reset"
          disabled={disabled}
          onClick={() => {
            onQueryChange("");
            onCategoryChange("all");
            onToneChange("default");
            resetPage();
            searchInput.current?.focus();
          }}
        >
          Reset emoji filters
        </button>
      )}
      {error ? (
        <div role="alert">
          Couldn’t load emojis.{" "}
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setError(false);
              setAttempt(attempt + 1);
            }}
          >
            Retry emojis
          </button>
        </div>
      ) : !choices.length ? (
        <p role="status">Loading emojis…</p>
      ) : (
        <>
          <span className="emoji-picker-count" role="status">
            {filtered.length
              ? `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, filtered.length)} of ${filtered.length.toLocaleString("en")} emojis`
              : "No emojis found. Try another word or category."}
          </span>
          <div className="note-emoji-grid" ref={grid}>
            {visible.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                aria-label={`Insert ${item.label} emoji`}
                title={item.label}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => onSelect(item.unicode)}
              >
                <span aria-hidden="true">{item.unicode}</span>
              </button>
            ))}
          </div>
          {filtered.length > pageSize && (
            <div className="emoji-picker-pages" aria-label="Emoji pages">
              <button
                type="button"
                disabled={disabled || page === 0}
                onClick={() => {
                  setPage(page - 1);
                  grid.current?.scrollTo(0, 0);
                }}
              >
                Previous emojis
              </button>
              <button
                type="button"
                disabled={disabled || (page + 1) * pageSize >= filtered.length}
                onClick={() => {
                  setPage(page + 1);
                  grid.current?.scrollTo(0, 0);
                }}
              >
                Next emojis
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
