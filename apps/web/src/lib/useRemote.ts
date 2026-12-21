import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "./api";
import { KEY_LABELS } from "./device";
import type { Key } from "@tv/core";

export interface RemoteStatus {
  tone: "idle" | "busy" | "error";
  message: string;
  /** Announced to screen readers even when nothing shows on screen. */
  announcement: string;
}

export function useRemote(deviceId: string) {
  const [status, setStatus] = useState<RemoteStatus>({ tone: "idle", message: "", announcement: "" });
  const timer = useRef<number | undefined>(undefined);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  const announce = useCallback((message: string) => {
    setStatus({ tone: "idle", message: "", announcement: message });
  }, []);

  const fail = useCallback((message: string) => {
    if (timer.current) window.clearTimeout(timer.current);
    setStatus({ tone: "error", message, announcement: message });
  }, []);

  const run = useCallback(
    async (action: () => Promise<unknown>, label: string) => {
      if (timer.current) window.clearTimeout(timer.current);
      setStatus({ tone: "busy", message: `${label} sent`, announcement: "" });
      try {
        await action();
        announce(`${label} sent`);
        return true;
      } catch (problem) {
        fail(problem instanceof ApiError ? problem.message : `${label} did not reach the TV.`);
        return false;
      }
    },
    [announce, fail],
  );

  const sendKey = useCallback(
    (key: Key) => run(() => api.key(deviceId, key), KEY_LABELS[key as keyof typeof KEY_LABELS] ?? "Key"),
    [deviceId, run],
  );

  const sendText = useCallback(
    (text: string) => run(() => api.text(deviceId, text), "Text"),
    [deviceId, run],
  );

  const setVolume = useCallback(
    (level: number) => run(() => api.volume(deviceId, level), "Volume"),
    [deviceId, run],
  );

  const launch = useCallback(
    (appId: string, name: string) => run(() => api.launch(deviceId, appId), name),
    [deviceId, run],
  );

  const clear = useCallback(() => setStatus({ tone: "idle", message: "", announcement: "" }), []);

  return { status, sendKey, sendText, setVolume, launch, clear, fail };
}
