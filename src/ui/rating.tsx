"use client";

import { type CSSProperties, useRef, useState } from "react";
import { Button } from "./controls";

const STARS = 5;
const STEP = 0.5;
/** The track is half a star longer than the stars. That first part means no rating. */
const PLACES = STARS / STEP + 1;

const filled = (rating: number) => ({ "--rating": rating }) as CSSProperties;

/** A saved rating as stars. Nothing shows without one. */
export function Stars({ rating }: { rating: number | null }) {
  if (!rating) return null;
  return (
    <span className="stars" role="img" aria-label={`Rated ${rating} of ${STARS}`} style={filled(rating)} />
  );
}

interface RatingInputProps {
  id: string;
  "aria-describedby"?: string;
  value: number | null;
  onChange: (rating: number | null) => void;
}

/**
 * Stars to click or drag across, in half steps. A native slider underneath gives the keys, touch and screen reader
 * support. Pointing at the stars shows what a click would choose.
 */
export function RatingInput({ value, onChange, ...control }: RatingInputProps) {
  const slider = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const shown = preview ?? value ?? 0;
  const settle = () => setPreview(null);
  return (
    <div className="rating">
      <input
        {...control}
        ref={slider}
        type="range"
        className="rating-stars"
        min={0}
        max={STARS}
        step={STEP}
        value={value ?? 0}
        aria-valuetext={value ? `${value} of ${STARS} stars` : "No rating"}
        style={filled(shown)}
        onChange={(event) => {
          settle();
          onChange(Number(event.target.value) || null);
        }}
        onPointerMove={(event) => {
          // A finger has no hover, and a drag already changes the value itself.
          if (event.pointerType === "touch" || event.buttons) return settle();
          const { left, width } = event.currentTarget.getBoundingClientRect();
          const place = Math.floor(((event.clientX - left) / width) * PLACES);
          setPreview(Math.min(STARS, Math.max(0, place * STEP)));
        }}
        onPointerLeave={settle}
        onPointerCancel={settle}
        onKeyDown={settle}
        onBlur={settle}
      />
      <span className="rating-text small" aria-hidden="true">
        {shown ? `${shown} of ${STARS}` : "No rating"}
      </span>
      {/* Its place stays without a rating, so choosing one moves nothing below. */}
      <span className="rating-clear" data-empty={value === null || undefined}>
        <Button
          kind="quiet"
          icon="close"
          iconOnly="Clear rating"
          onClick={() => {
            onChange(null);
            // This button goes with the rating.
            slider.current?.focus();
          }}
        />
      </span>
    </div>
  );
}
