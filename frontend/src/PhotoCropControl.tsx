import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { centeredCrop, transformCrop } from "./photoCrop";
import type { CropPoint, PhotoCrop } from "./photoCrop";

type Source = { width: number; height: number };
type Props = {
  photo: string;
  source: Source;
  crop: PhotoCrop;
  disabled: boolean;
  onChange: (crop: PhotoCrop) => boolean;
};
type Gesture = { crop: PhotoCrop; point: CropPoint; distance: number };
type SafariGestureEvent = Event & {
  scale?: number;
  clientX?: number;
  clientY?: number;
};

function pointerMetrics(points: Map<number, CropPoint>) {
  const [first, second] = [...points.values()];
  if (!first) return null;
  return second
    ? {
        point: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
        distance: Math.hypot(first.x - second.x, first.y - second.y),
      }
    : { point: first, distance: 0 };
}

export default function PhotoCropControl(props: Props) {
  const element = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  const points = useRef(new Map<number, CropPoint>());
  const gesture = useRef<Gesture | null>(null);
  const safariGesture = useRef<Gesture | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const helpId = useId();
  useLayoutEffect(() => {
    latest.current = props;
    if (props.disabled) {
      points.current.clear();
      gesture.current = null;
      safariGesture.current = null;
    }
  });

  function apply(next: PhotoCrop) {
    if (latest.current.disabled || !latest.current.onChange(next)) return false;
    latest.current = { ...latest.current, crop: next };
    return true;
  }
  function localPoint(clientX?: number, clientY?: number): CropPoint {
    const rect = element.current!.getBoundingClientRect();
    return {
      x: clientX === undefined ? 0.5 : (clientX - rect.left) / rect.width,
      y: clientY === undefined ? 0.5 : (clientY - rect.top) / rect.height,
    };
  }
  const rebaseGesture = useCallback(() => {
    const current = pointerMetrics(points.current);
    gesture.current = current
      ? { ...current, crop: latest.current.crop }
      : null;
  }, []);
  function endPointer(id: number) {
    if (!points.current.delete(id)) return;
    rebaseGesture();
  }

  useEffect(() => {
    const node = element.current!;
    node.focus();
    const wheel = (event: WheelEvent) => {
      if (latest.current.disabled) return;
      // A local, non-passive listener keeps wheel/trackpad zoom inside this photo.
      event.preventDefault();
      if (safariGesture.current || points.current.size || !event.deltaY) return;
      const units =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? node.clientHeight
            : 1;
      const zoom =
        latest.current.crop.zoom *
        Math.exp(-event.deltaY * units * (event.ctrlKey ? 0.01 : 0.002));
      const point = localPoint(event.clientX, event.clientY);
      apply(
        transformCrop(
          latest.current.crop,
          latest.current.source,
          zoom,
          point,
          point,
        ),
      );
    };
    // Safari on Mac uses GestureEvent for trackpad pinches; touch uses Pointer Events.
    const start = (event: SafariGestureEvent) => {
      if (latest.current.disabled) return;
      event.preventDefault();
      gesture.current = null;
      safariGesture.current = {
        crop: latest.current.crop,
        point: localPoint(event.clientX, event.clientY),
        distance: 0,
      };
    };
    const change = (event: SafariGestureEvent) => {
      const initial = safariGesture.current;
      if (
        latest.current.disabled ||
        !initial ||
        !event.scale ||
        !Number.isFinite(event.scale) ||
        event.scale < 0
      )
        return;
      event.preventDefault();
      apply(
        transformCrop(
          initial.crop,
          latest.current.source,
          initial.crop.zoom * event.scale,
          initial.point,
          initial.point,
        ),
      );
    };
    const end = (event: Event) => {
      if (safariGesture.current) event.preventDefault();
      safariGesture.current = null;
      rebaseGesture();
    };
    node.addEventListener("wheel", wheel, { passive: false });
    node.addEventListener("gesturestart", start, { passive: false });
    node.addEventListener("gesturechange", change, { passive: false });
    node.addEventListener("gestureend", end, { passive: false });
    return () => {
      node.removeEventListener("wheel", wheel);
      node.removeEventListener("gesturestart", start);
      node.removeEventListener("gesturechange", change);
      node.removeEventListener("gestureend", end);
    };
  }, [rebaseGesture]);

  return (
    <>
      <div
        ref={element}
        className="photo-crop-preview"
        role="group"
        aria-label="Photo crop preview"
        aria-describedby={helpId}
        aria-disabled={props.disabled}
        tabIndex={props.disabled ? -1 : 0}
        style={{ backgroundImage: `url("${props.photo}")` }}
        onPointerDown={(event) => {
          if (
            latest.current.disabled ||
            event.button !== 0 ||
            points.current.size >= 2
          )
            return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          points.current.set(
            event.pointerId,
            localPoint(event.clientX, event.clientY),
          );
          rebaseGesture();
        }}
        onPointerMove={(event) => {
          if (latest.current.disabled || !points.current.has(event.pointerId))
            return;
          points.current.set(
            event.pointerId,
            localPoint(event.clientX, event.clientY),
          );
          if (safariGesture.current) return;
          const initial = gesture.current;
          const current = pointerMetrics(points.current);
          if (!initial || !current) return;
          const zoom =
            initial.distance > 0
              ? (initial.crop.zoom * current.distance) / initial.distance
              : initial.crop.zoom;
          apply(
            transformCrop(
              initial.crop,
              latest.current.source,
              zoom,
              initial.point,
              current.point,
            ),
          );
        }}
        onPointerUp={(event) => endPointer(event.pointerId)}
        onPointerCancel={(event) => endPointer(event.pointerId)}
        onLostPointerCapture={(event) => endPointer(event.pointerId)}
        onKeyDown={(event) => {
          if (
            latest.current.disabled ||
            event.metaKey ||
            event.ctrlKey ||
            event.altKey ||
            points.current.size ||
            safariGesture.current
          )
            return;
          const current = latest.current.crop;
          const center = { x: 0.5, y: 0.5 };
          const step =
            (event.shiftKey ? 40 : 10) / event.currentTarget.clientWidth;
          const moves: Record<string, CropPoint> = {
            ArrowLeft: { x: -step, y: 0 },
            ArrowRight: { x: step, y: 0 },
            ArrowUp: { x: 0, y: -step },
            ArrowDown: { x: 0, y: step },
          };
          let next: PhotoCrop;
          if (event.key === "Home") next = centeredCrop;
          else if (["+", "=", "-", "_"].includes(event.key)) {
            const factor =
              event.key === "-" || event.key === "_" ? 1 / 1.1 : 1.1;
            next = transformCrop(
              current,
              latest.current.source,
              current.zoom * factor,
              center,
              center,
            );
          } else if (moves[event.key]) {
            const move = moves[event.key];
            next = transformCrop(
              current,
              latest.current.source,
              current.zoom,
              center,
              { x: center.x + move.x, y: center.y + move.y },
            );
          } else return;
          event.preventDefault();
          event.stopPropagation();
          if (apply(next))
            setAnnouncement(
              `Zoom ${Math.round(next.zoom * 100)} percent. Position ${Math.round(next.x)} percent horizontal, ${Math.round(next.y)} percent vertical.`,
            );
        }}
      />
      <span className="sr-only" id={helpId}>
        Drag to move the photo. Pinch or scroll to zoom. With the keyboard, use
        arrow keys to move, plus and minus to zoom, and Home to reset.
      </span>
      <span className="sr-only" role="status">
        {announcement}
      </span>
    </>
  );
}
