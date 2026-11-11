import type { Sticker } from "./types";
export const NOTE_WIDTH = 240;
export function noteHeight(note: Pick<Sticker, "title" | "content">): number {
  const lines = note.content
    .split("\n")
    .reduce(
      (count, line) => count + Math.max(1, Math.ceil(line.length / 23)),
      0,
    );
  return Math.max(
    220,
    112 + Math.ceil(note.title.length / 20) * 24 + lines * 20,
  );
}
/** Reserve an open cell, including room for the paper's slight rotation. */
export function nextNotePosition(
  notes: Sticker[],
  width: number,
): { x: number; y: number } {
  const right = Math.max(24, width - NOTE_WIDTH - 24);
  const bottom = Math.max(
    24,
    ...notes.map((note) => note.y + noteHeight(note) + 32),
  );
  for (let y = 24; y <= bottom + 264; y += 264) {
    for (let x = 24; x <= right; x += 264) {
      const overlaps = notes.some(
        (note) =>
          x + NOTE_WIDTH + 8 > note.x &&
          x < note.x + NOTE_WIDTH + 8 &&
          y + 228 > note.y &&
          y < note.y + noteHeight(note) + 8,
      );
      if (!overlaps) return { x, y };
    }
  }
  return { x: 24, y: bottom };
}
