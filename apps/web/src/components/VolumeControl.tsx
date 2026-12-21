import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Volume1, Volume2, VolumeX } from "lucide-react";
import type { VolumeState } from "@tv/core";

interface VolumeControlProps {
  volume?: VolumeState;
  onCommit: (level: number) => Promise<boolean>;
}

const COMMIT_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

export function VolumeControl({ volume, onCommit }: VolumeControlProps) {
  const id = useId();
  const reported = typeof volume?.level === "number" ? Math.round(volume.level) : null;
  const max = volume?.max && volume.max > 0 ? Math.round(volume.max) : 100;
  const current = reported === null ? 0 : Math.min(max, Math.max(0, reported));
  const [draft, setDraft] = useState(current);
  const dragging = useRef(false);
  const lastSent = useRef(current);

  useEffect(() => {
    lastSent.current = current;
    if (!dragging.current) setDraft(current);
  }, [current]);

  const commit = async (input: HTMLInputElement) => {
    dragging.current = false;
    const next = Math.min(max, Math.max(0, Math.round(Number(input.value))));
    if (next === lastSent.current) return;
    lastSent.current = next;
    const ok = await onCommit(next);
    if (!ok) {
      lastSent.current = current;
      setDraft(current);
    }
  };

  const value = Math.min(max, Math.max(0, draft));
  const muted = Boolean(volume?.muted);
  const Icon = muted || value === 0 ? VolumeX : value < max / 2 ? Volume1 : Volume2;
  const readout = reported === null ? "—" : muted ? "Muted" : `${value}`;
  const fill = `${(value / max) * 100}%`;

  return (
    <div className="volume-control">
      <div className="volume-control-head">
        <label className="volume-control-label" htmlFor={id}>
          Volume
        </label>
        <span className="volume-control-value" aria-hidden="true">
          {readout}
        </span>
      </div>
      <div className="volume-control-row">
        <Icon className="volume-control-icon" aria-hidden="true" size={18} strokeWidth={2} />
        <input
          id={id}
          className="volume-slider"
          type="range"
          min={0}
          max={max}
          step={1}
          value={value}
          disabled={reported === null}
          aria-valuetext={reported === null ? "Volume unavailable" : `${value} of ${max}${muted ? ", muted" : ""}`}
          style={{ "--volume-fill": fill } as CSSProperties}
          onChange={(event) => {
            dragging.current = true;
            setDraft(Number(event.currentTarget.value));
          }}
          onPointerDown={() => {
            dragging.current = true;
          }}
          onPointerUp={(event) => void commit(event.currentTarget)}
          onPointerCancel={() => {
            dragging.current = false;
            setDraft(current);
          }}
          onKeyUp={(event) => {
            if (COMMIT_KEYS.has(event.key)) void commit(event.currentTarget);
          }}
          onBlur={(event) => {
            if (dragging.current) void commit(event.currentTarget);
          }}
        />
      </div>
    </div>
  );
}
