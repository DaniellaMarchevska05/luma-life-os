import { useEffect, useRef, useState } from "react";
import ProfileAvatar from "./ProfileAvatar";

import { centeredCrop, clampPosition, cropPhoto, readPhoto } from "./photoCrop";
import type { PhotoCrop } from "./photoCrop";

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
  const focusAdjust = useRef(false);
  const [cropOpen, setCropOpen] = useState(false);
  const generation = useRef(0);
  const [preparing, setPreparing] = useState(false);
  const bitmap = useRef<ImageBitmap | null>(null);
  const [source, setSource] = useState<{
    width: number;
    height: number;
    saved: boolean;
  } | null>(null);
  const [crop, setCrop] = useState<PhotoCrop>(centeredCrop);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    crop: PhotoCrop;
    size: number;
  } | null>(null);
  const [error, setError] = useState("");
  useEffect(
    () => () => {
      generation.current++;
      bitmap.current?.close();
      bitmap.current = null;
    },
    [],
  );
  async function choosePhoto(file: File, saved = false) {
    const current = ++generation.current;
    setPreparing(true);
    onBusyChange(true);
    setError("");
    let next: ImageBitmap | null = null;
    try {
      next = await readPhoto(file);
      if (current !== generation.current) return;
      const preview = cropPhoto(next, centeredCrop);
      bitmap.current?.close();
      bitmap.current = next;
      next = null;
      drag.current = null;
      setSource({
        width: bitmap.current.width,
        height: bitmap.current.height,
        saved,
      });
      setCrop(centeredCrop);
      setCropOpen(true);
      if (!saved) onChange(preview);
    } catch (cause) {
      if (current === generation.current)
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not prepare your photo.",
        );
    } finally {
      next?.close();
      if (current === generation.current) {
        setPreparing(false);
        onBusyChange(false);
      }
    }
  }
  function updateCrop(next: PhotoCrop) {
    if (!bitmap.current || disabled || preparing) return;
    try {
      const preview = cropPhoto(bitmap.current, next);
      setCrop(next);
      onChange(preview);
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not adjust your photo.",
      );
    }
  }
  const side = source ? Math.min(source.width, source.height) / crop.zoom : 0;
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
          JPEG, PNG or WebP, up to 10 MB. Choose a photo, then adjust the crop.
        </p>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="Choose profile photo"
          aria-describedby="profile-photo-hint"
          hidden
          disabled={disabled || preparing}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void choosePhoto(file);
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
          {photo && !cropOpen && (
            <button
              type="button"
              className="text-button"
              disabled={disabled || preparing}
              ref={(button) => {
                if (button && focusAdjust.current) {
                  button.focus();
                  focusAdjust.current = false;
                }
              }}
              onClick={() => {
                if (source) {
                  setCropOpen(true);
                  return;
                }
                try {
                  const bytes = Uint8Array.from(
                    atob(photo.split(",")[1]),
                    (letter) => letter.charCodeAt(0),
                  );
                  void choosePhoto(
                    new File([bytes], "saved-photo.jpg", {
                      type: "image/jpeg",
                    }),
                    true,
                  );
                } catch {
                  setError("Choose the original photo again to adjust it.");
                }
              }}
            >
              Adjust crop
            </button>
          )}
          {photo && (
            <button
              type="button"
              className="text-button"
              disabled={disabled || preparing}
              onClick={() => {
                bitmap.current?.close();
                bitmap.current = null;
                drag.current = null;
                setSource(null);
                setCropOpen(false);
                setCrop(centeredCrop);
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
      {source && photo && cropOpen && (
        <div
          className="photo-crop-editor"
          role="group"
          aria-label="Adjust photo crop"
        >
          <div
            className="photo-crop-preview"
            role="img"
            aria-label="Photo crop preview"
            aria-describedby="photo-crop-help"
            style={{ backgroundImage: `url("${photo}")` }}
            onPointerDown={(event) => {
              if (
                disabled ||
                preparing ||
                !event.isPrimary ||
                event.button !== 0
              )
                return;
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = {
                id: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                crop,
                size: event.currentTarget.clientWidth,
              };
            }}
            onPointerMove={(event) => {
              const start = drag.current;
              if (!start || start.id !== event.pointerId) return;
              const cropSide =
                Math.min(source.width, source.height) / start.crop.zoom;
              const move = (
                delta: number,
                dimension: number,
                position: number,
              ) =>
                dimension > cropSide
                  ? clampPosition(
                      position -
                        ((delta * cropSide) /
                          start.size /
                          (dimension - cropSide)) *
                          100,
                    )
                  : 50;
              updateCrop({
                ...start.crop,
                x: move(event.clientX - start.x, source.width, start.crop.x),
                y: move(event.clientY - start.y, source.height, start.crop.y),
              });
            }}
            onPointerUp={() => {
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
          />
          <div className="photo-crop-controls">
            <p id="photo-crop-help" className="small muted">
              Drag to reposition, or use the sliders.
            </p>
            <label>
              <span>Zoom · {crop.zoom.toFixed(2)}×</span>
              <input
                aria-label="Photo zoom"
                autoFocus
                type="range"
                min="1"
                max="3"
                step="0.05"
                value={crop.zoom}
                disabled={disabled || preparing}
                onChange={(event) =>
                  updateCrop({ ...crop, zoom: Number(event.target.value) })
                }
              />
            </label>
            <label>
              Horizontal position
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={crop.x}
                disabled={disabled || preparing || source.width <= side}
                onChange={(event) =>
                  updateCrop({ ...crop, x: Number(event.target.value) })
                }
              />
            </label>
            <label>
              Vertical position
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={crop.y}
                disabled={disabled || preparing || source.height <= side}
                onChange={(event) =>
                  updateCrop({ ...crop, y: Number(event.target.value) })
                }
              />
            </label>
            <button
              type="button"
              className="text-button"
              disabled={disabled || preparing}
              onClick={() => updateCrop(centeredCrop)}
            >
              Reset crop
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={disabled || preparing}
              onClick={() => {
                focusAdjust.current = true;
                setCropOpen(false);
              }}
            >
              Done cropping
            </button>
            {source.saved && (
              <p className="small muted">
                To include more of the original photo, choose it again.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
