import type { Key } from "@tv/core";

const LAYOUT: (number | null)[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, null, 0, null];

interface DialpadProps {
  id?: string;
  supported: Set<Key>;
  onKey: (key: Key) => void;
}

export function Dialpad({ id, supported, onKey }: DialpadProps) {
  return (
    <div id={id} className="dialpad" role="group" aria-label="Number pad">
      {LAYOUT.map((digit, index) =>
        digit === null ? (
          <span key={`pad-${index}`} aria-hidden="true" />
        ) : (
          <button
            type="button"
            key={digit}
            className="dialpad-key"
            aria-label={`${digit}`}
            disabled={!supported.has(`digit${digit}` as Key)}
            onClick={() => onKey(`digit${digit}` as Key)}
          >
            {digit}
          </button>
        ),
      )}
    </div>
  );
}
