import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import type { Key } from "@tv/core";

interface PadProps {
  supported: Set<Key>;
  onKey: (key: Key) => void;
}

export function Pad({ supported, onKey }: PadProps) {
  const key = (name: Key, label: string, Icon: typeof ChevronUp, area: string) => (
    <button
      type="button"
      className={`pad-key ${area}`}
      aria-label={label}
      disabled={!supported.has(name)}
      onClick={() => onKey(name)}
    >
      <Icon aria-hidden="true" strokeWidth={2} />
    </button>
  );

  return (
    <div className="pad" role="group" aria-label="Direction pad">
      {key("up", "Up", ChevronUp, "pad-grid-up")}
      {key("left", "Left", ChevronLeft, "pad-grid-left")}
      <button
        type="button"
        className="pad-key pad-grid-select pad-key-select"
        aria-label="Select"
        disabled={!supported.has("select")}
        onClick={() => onKey("select")}
      >
        OK
      </button>
      {key("right", "Right", ChevronRight, "pad-grid-right")}
      {key("down", "Down", ChevronDown, "pad-grid-down")}
    </div>
  );
}
