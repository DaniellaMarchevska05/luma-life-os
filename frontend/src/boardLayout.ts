export const NOTE_WIDTH = 240;
export const NOTE_GAP = 24;
export interface NoteSize {
  width: number;
  height: number;
}
export interface NotePosition {
  x: number;
  y: number;
}
export interface NoteGeometry extends NotePosition, NoteSize {
  rotation: number;
}
export interface NoteBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

/** Border-box dimensions from layout, before the paper's rotation. */
export function renderedNoteSize(element: HTMLElement): NoteSize {
  const style = getComputedStyle(element);
  const extraWidth =
    style.boxSizing === "border-box"
      ? 0
      : parseFloat(style.paddingLeft) +
        parseFloat(style.paddingRight) +
        parseFloat(style.borderLeftWidth) +
        parseFloat(style.borderRightWidth);
  const extraHeight =
    style.boxSizing === "border-box"
      ? 0
      : parseFloat(style.paddingTop) +
        parseFloat(style.paddingBottom) +
        parseFloat(style.borderTopWidth) +
        parseFloat(style.borderBottomWidth);
  return {
    width: Math.ceil(parseFloat(style.width) + extraWidth),
    height: Math.ceil(parseFloat(style.height) + extraHeight),
  };
}
/** CSS rotates each paper about its center. Include its resulting footprint. */
export function noteBounds(note: NoteGeometry): NoteBounds {
  const angle = (note.rotation * Math.PI) / 180;
  const width =
    Math.abs(note.width * Math.cos(angle)) +
    Math.abs(note.height * Math.sin(angle));
  const height =
    Math.abs(note.height * Math.cos(angle)) +
    Math.abs(note.width * Math.sin(angle));
  const left = note.x + (note.width - width) / 2;
  const top = note.y + (note.height - height) / 2;
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
  };
}
export function noteMovementBounds(
  canvas: NoteSize,
  note: NoteSize,
  rotation: number,
) {
  const footprint = noteBounds({ ...note, x: 0, y: 0, rotation });
  const minX = Math.max(0, -footprint.left);
  const minY = Math.max(0, -footprint.top);
  return {
    minX,
    minY,
    maxX: Math.max(minX, Math.min(10000, canvas.width - footprint.right)),
    maxY: Math.max(minY, Math.min(10000, canvas.height - footprint.bottom)),
  };
}
/** Find a gap for the final rendered candidate without moving existing notes. */
export function nextNotePosition(
  notes: NoteGeometry[],
  candidate: NoteSize & { rotation: number },
  canvasWidth: number,
): NotePosition {
  const occupied = notes.map(noteBounds);
  const footprint = noteBounds({ ...candidate, x: 0, y: 0 });
  const minX = Math.ceil(Math.max(NOTE_GAP, NOTE_GAP - footprint.left));
  const minY = Math.ceil(Math.max(NOTE_GAP, NOTE_GAP - footprint.top));
  const maxX = Math.max(minX, canvasWidth - NOTE_GAP - footprint.right);
  const xs = [
    minX,
    ...occupied.map((rect) =>
      Math.ceil(rect.right + NOTE_GAP - footprint.left),
    ),
  ]
    .filter((x) => x >= minX && x <= maxX && x <= 10000)
    .sort((a, b) => a - b);
  const ys = [
    minY,
    ...occupied.map((rect) =>
      Math.ceil(rect.bottom + NOTE_GAP - footprint.top),
    ),
  ]
    .filter((y) => y >= minY && y <= 10000)
    .sort((a, b) => a - b);
  for (const y of ys) {
    for (const x of xs) {
      const rect = noteBounds({ ...candidate, x, y });
      if (
        !occupied.some(
          (other) =>
            rect.left < other.right + NOTE_GAP &&
            rect.right + NOTE_GAP > other.left &&
            rect.top < other.bottom + NOTE_GAP &&
            rect.bottom + NOTE_GAP > other.top,
        )
      )
        return { x, y };
    }
  }
  throw new Error(
    "There is no free space for this note within the board limits. Move or shorten an existing note and try again.",
  );
}
