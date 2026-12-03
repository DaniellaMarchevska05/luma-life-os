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
