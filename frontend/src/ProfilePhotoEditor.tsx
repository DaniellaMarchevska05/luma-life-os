import { useEffect, useRef, useState } from "react";
import ProfileAvatar from "./ProfileAvatar";

async function preparePhoto(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Choose a JPEG, PNG or WebP image.");
  if (file.size > 10 * 1024 * 1024)
    throw new Error("Choose an image smaller than 10 MB.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This image could not be opened. Try another photo.");
  }
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    if (!side) throw new Error("This image has no visible pixels.");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.min(256, side);
    const context = canvas.getContext("2d");
    if (!context)
      throw new Error("Could not prepare your photo. Please try again.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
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
  } finally {
    bitmap.close();
  }
}

export default function ProfilePhotoEditor({
  name,
  photo,
  disabled,
  onChange,
  onBusyChange,
}: {
  name: string;
  photo: string | null;
  disabled: boolean;
  onChange: (photo: string | null) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  return (
    <div
      className="profile-photo-editor"
      role="group"
      aria-label="Profile photo"
    >
      <span
        className="avatar large-avatar"
        role="img"
        aria-label="Profile photo preview"
      >
        <ProfileAvatar name={name} photo={photo} />
      </span>
      <div className="profile-photo-options">
        <span className="field-label">Profile photo</span>
        <p id="profile-photo-hint" className="small muted">
          JPEG, PNG or WebP, up to 10 MB. Your photo is cropped to a circle.
        </p>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="Choose profile photo"
          aria-describedby="profile-photo-hint"
          hidden
          disabled={disabled || preparing}
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            const current = ++generation.current;
            setPreparing(true);
            onBusyChange(true);
            setError("");
            try {
              const next = await preparePhoto(file);
              if (current === generation.current) onChange(next);
            } catch (cause) {
              if (current === generation.current)
                setError(
                  cause instanceof Error
                    ? cause.message
                    : "Could not prepare your photo.",
                );
            } finally {
              if (current === generation.current) {
                setPreparing(false);
                onBusyChange(false);
              }
            }
          }}
        />
        <div className="profile-photo-actions">
          <button
            type="button"
            className="button secondary"
            disabled={disabled || preparing}
            onClick={() => input.current?.click()}
          >
            {photo ? "Change photo" : "Choose photo"}
          </button>
          {photo && (
            <button
              type="button"
              className="text-button"
              disabled={disabled || preparing}
              onClick={() => {
                onChange(null);
                setError("");
              }}
            >
              Remove photo
            </button>
          )}
        </div>
        {preparing && (
          <p className="small muted" role="status">
            Preparing photo…
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
