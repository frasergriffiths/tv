import { useCallback, useEffect, useState } from "react";
import type { Device } from "./api";

const HASH = /^#\/tv\/(.+)$/;

function readHash(): string | null {
  const match = HASH.exec(window.location.hash);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

/** Keeps the open remote in the address bar so a refresh lands on the same screen. */
export function useSelectedDevice(devices: Device[]) {
  const [selectedId, setSelectedId] = useState<string | null>(readHash);

  useEffect(() => {
    const onHashChange = () => setSelectedId(readHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const select = useCallback((id: string | null) => {
    window.location.hash = id ? `#/tv/${encodeURIComponent(id)}` : "";
    setSelectedId(id);
  }, []);

  const selected = selectedId ? (devices.find((device) => device.id === selectedId) ?? null) : null;

  return { selectedId, selected, select };
}
