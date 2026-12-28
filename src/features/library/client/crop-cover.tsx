"use client";

import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from "react";
import { apiFile, messageOf } from "@/ui/api";
import { Button, CancelButton, CardChoice, Dialog } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { Slider } from "@/ui/slider";
import {
  centered,
  type CoverCrop,
  type CoverShape,
  cropOf,
  dragged,
  type Framing,
  framingOf,
  MAX_ZOOM,
  shapeOf,
} from "../shared/cover-crop";
import type { Medium } from "../shared/media";
import type { PictureSource } from "./cover";
import { picture, release } from "./cover-pictures";

const SHAPES: { value: CoverShape; label: string; icon: CoverShape }[] = [
  { value: "tall", label: "Tall", icon: "tall" },
  { value: "wide", label: "Wide", icon: "wide" },
];

/** Move and size a whole picture so that only this part of it fills the frame around it. */
export const cropStyle = ({ x, y, width }: CoverCrop): CSSProperties => ({
  inlineSize: `${100 / width}%`,
  translate: `${-100 * x}% ${-100 * y}%`,
});

/** Where a slider stands, in words. */
const place = (value: number, start: string, end: string) => {
  const percent = Math.round(value * 100);
  return percent === 0 ? start : percent === 50 ? "Middle" : percent === 100 ? end : `${percent}%`;
};

interface CropCoverProps {
  open: boolean;
  /** A picture the server keeps, or the address of one in this tab. */
  source: PictureSource | string;
  medium: Medium;
  crop: CoverCrop | null;
  /** It opened by itself after the picture came. The picture is kept either way, so leaving only skips the crop. */
  isNew: boolean;
  onClose: () => void;
  onCrop: (crop: CoverCrop) => Promise<void> | void;
  /** The popup is gone, so what the page says now is heard. */
  onDone: () => void;
}

/** Choose the shape of a cover and the part of its picture that shows. The picture itself is never cut. */
export function CropCover({ open, onClose, ...form }: CropCoverProps) {
  return (
    <Dialog title="Crop the cover" open={open} onClose={onClose}>
      <CropForm {...form} onClose={onClose} />
    </Dialog>
  );
}

function CropForm({ source, medium, crop, isNew, onClose, onCrop, onDone }: Omit<CropCoverProps, "open">) {
  const [loaded, setLoaded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Known once the picture has its size. */
  const [ratio, setRatio] = useState<number | null>(null);
  const [first, setFirst] = useState<Framing | null>(null);
  const [framing, setFraming] = useState<Framing>(() => centered(shapeOf(crop, medium)));
  const frame = useRef<HTMLDivElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const isOwn = typeof source === "string";
  const name = isOwn ? null : source.name;
  const path = isOwn ? "" : source.path;
  useEffect(() => {
    if (name === null) return;
    let live = true;
    picture(name, () => apiFile("GET", path)).then(
      (url) => live && setLoaded(url),
      (reason) => live && setError(messageOf(reason)),
    );
    return () => {
      live = false;
      release(name);
    };
  }, [name, path]);
  const url = isOwn ? source : loaded;
  const dirty = first !== null && JSON.stringify(first) !== JSON.stringify(framing);
  useEntered({ dirty, busy });
  const change = (next: Partial<Framing>) => !busy && setFraming((now) => ({ ...now, ...next }));
  const shown = ratio === null ? null : cropOf(framing, ratio);
  /** The whole width or height shows, so there is nowhere to move. */
  const isFull = {
    across: shown !== null && shown.width > 0.999,
    down: shown !== null && shown.height > 0.999,
  };
  const save = async () => {
    if (!shown || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onCrop(shown);
      onClose();
      setTimeout(onDone, 100);
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    const from = last.current;
    const box = frame.current;
    if (!from || !box || ratio === null || busy) return;
    const right = (event.clientX - from.x) / box.clientWidth;
    const below = (event.clientY - from.y) / box.clientHeight;
    last.current = { x: event.clientX, y: event.clientY };
    setFraming((now) => dragged(now, ratio, right, below));
  };
  return (
    <div className="stack crop-cover">
      <CardChoice
        legend="Shape"
        quietLegend
        first
        name="cover-shape"
        value={framing.shape}
        options={SHAPES}
        disabled={busy}
        onChange={(shape) => change({ shape })}
      />
      {/* Dragging is a second way to do what the sliders do, so assistive technology meets only those. */}
      <div
        className="crop-stage"
        aria-hidden="true"
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          last.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={(event) => event.isPrimary && drag(event)}
        onLostPointerCapture={() => void (last.current = null)}
      >
        <div ref={frame} className="crop-frame" data-shape={framing.shape}>
          {url && (
            // A picture in this tab. next/image has nothing to fetch.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={url}
              alt=""
              draggable={false}
              data-ready={shown ? "" : undefined}
              style={shown ? cropStyle(shown) : undefined}
              onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
                const next = naturalWidth / naturalHeight;
                const start = crop ? framingOf(crop, next) : framing;
                setRatio(next);
                setFraming(start);
                setFirst(start);
              }}
              onError={() => setError("This picture could not be shown. Close this and try another.")}
            />
          )}
        </div>
      </div>
      <Slider
        label="Zoom"
        min={1}
        max={MAX_ZOOM}
        step={0.05}
        value={framing.zoom}
        text={`${Math.round(framing.zoom * 100)}%`}
        disabled={!shown}
        onChange={(zoom) => change({ zoom })}
      />
      <div className="grid crop-moves">
        <Slider
          label="Horizontal position"
          min={0}
          max={100}
          value={framing.across * 100}
          text={isFull.across ? "Full width" : place(framing.across, "Left edge", "Right edge")}
          disabled={!shown || isFull.across}
          onChange={(across) => change({ across: across / 100 })}
        />
        <Slider
          label="Vertical position"
          min={0}
          max={100}
          value={framing.down * 100}
          text={isFull.down ? "Full height" : place(framing.down, "Top", "Bottom")}
          disabled={!shown || isFull.down}
          onChange={(down) => change({ down: down / 100 })}
        />
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="row row-end">
        <CancelButton busy={busy} label={isNew ? "Skip cropping" : undefined} />
        <Button kind="primary" busy={busy} aria-disabled={!shown || busy} onClick={() => void save()}>
          Use this crop
        </Button>
      </div>
    </div>
  );
}
