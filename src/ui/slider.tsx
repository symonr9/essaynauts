"use client";

import { useId } from "react";

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** What each end means, shown under the track. */
  ends?: readonly [string, string];
  /** The value in words, shown beside the label and read aloud. */
  text: string;
  disabled?: boolean;
  onChange: (value: number) => void;
  /** The reader let go. Save here, so dragging never sends a request for every step. */
  onCommit?: () => void;
}

/** A native range input with its value in words. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  ends,
  text,
  disabled,
  onChange,
  onCommit,
}: SliderProps) {
  const id = useId();
  return (
    <div className="field slider">
      <div className="row row-between">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="small quiet" aria-live="off">
          {text}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={text}
        onChange={(event) => onChange(Number(event.target.value))}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
        onBlur={onCommit}
      />
      {ends && (
        <div className="row row-between small quiet" aria-hidden="true">
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </div>
      )}
    </div>
  );
}
