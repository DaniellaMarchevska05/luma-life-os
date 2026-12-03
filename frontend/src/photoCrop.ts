export type PhotoCrop = { zoom: number; x: number; y: number };
export const centeredCrop: PhotoCrop = { zoom: 1, x: 50, y: 50 };
export const clampPosition = (value: number) =>
  Math.max(0, Math.min(100, value));

export async function readPhoto(file: File): Promise<ImageBitmap> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Choose a JPEG, PNG or WebP image.");
  if (file.size > 10 * 1024 * 1024)
    throw new Error("Choose an image smaller than 10 MB.");
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This image could not be opened. Try another photo.");
  }
}

export function cropPhoto(bitmap: ImageBitmap, crop: PhotoCrop): string {
  const side = Math.min(bitmap.width, bitmap.height) / crop.zoom;
  if (!side) throw new Error("This image has no visible pixels.");
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.max(1, Math.min(256, Math.floor(side)));
  const context = canvas.getContext("2d");
  if (!context)
    throw new Error("Could not prepare your photo. Please try again.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(
    bitmap,
    ((bitmap.width - side) * crop.x) / 100,
    ((bitmap.height - side) * crop.y) / 100,
    side,
    side,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  // Keep the entire profile update within the API's existing 100 KB limit.
  for (const quality of [0.85, 0.7, 0.55]) {
    const photo = canvas.toDataURL("image/jpeg", quality);
    if (photo.startsWith("data:image/jpeg;base64,") && photo.length <= 80_000)
      return photo;
  }
  throw new Error("This image is too detailed. Try a smaller photo.");
}

export type CropPoint = { x: number; y: number };

// Keep the same source pixel under the finger/cursor as the image moves or scales.
export function transformCrop(
  crop: PhotoCrop,
  source: { width: number; height: number },
  requestedZoom: number,
  from: CropPoint,
  to: CropPoint,
): PhotoCrop {
  const zoom = Math.max(1, Math.min(3, requestedZoom));
  const originalSide = Math.min(source.width, source.height) / crop.zoom;
  const side = Math.min(source.width, source.height) / zoom;
  const position = (
    dimension: number,
    previous: number,
    start: number,
    finish: number,
  ) => {
    if (dimension <= side) return 50;
    const anchor =
      ((dimension - originalSide) * previous) / 100 + start * originalSide;
    return clampPosition(((anchor - finish * side) / (dimension - side)) * 100);
  };
  return {
    zoom,
    x: position(source.width, crop.x, from.x, to.x),
    y: position(source.height, crop.y, from.y, to.y),
  };
}
