import type { App, Device, Key } from "@tv/core";

export type { App, Device, Key };

export interface NetworkInfo {
  addresses: { address: string }[];
  bridge: { host: string; port: number };
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: { "Content-Type": "application/json", ...init.headers },
    });
  } catch {
    throw new ApiError("The bridge is not running.", "offline");
  }

  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new ApiError(
      typeof body.error === "string" ? body.error : `The bridge answered ${response.status}.`,
      typeof body.code === "string" ? body.code : "failed",
    );
  }
  return body as T;
}

const post = (path: string, body?: unknown) =>
  call<{ ok: true }>(path, { method: "POST", body: body ? JSON.stringify(body) : undefined });

export const api = {
  devices: () => call<{ devices: Device[]; scanned: boolean }>("/api/devices"),
  network: () => call<NetworkInfo>("/api/network"),
  rescan: () => call<{ devices: Device[] }>("/api/devices/scan", { method: "POST" }).then((result) => result.devices),
  add: (host: string) =>
    call<{ device: Device }>("/api/devices/add", { method: "POST", body: JSON.stringify({ host }) }).then(
      (result) => result.device,
    ),
  rename: (id: string, name: string) =>
    call<{ device: Device }>(`/api/devices/${encodeURIComponent(id)}/rename`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }).then((result) => result.device),
  refresh: (id: string) =>
    call<{ device: Device }>(`/api/devices/${encodeURIComponent(id)}/refresh`, { method: "POST" }).then(
      (result) => result.device,
    ),
  key: (id: string, key: Key) => post(`/api/devices/${encodeURIComponent(id)}/key`, { key }),
  text: (id: string, text: string) => post(`/api/devices/${encodeURIComponent(id)}/text`, { text }),
  volume: (id: string, level: number) => post(`/api/devices/${encodeURIComponent(id)}/volume`, { level }),
  mute: (id: string, muted: boolean) => post(`/api/devices/${encodeURIComponent(id)}/mute`, { muted }),
  apps: (id: string) =>
    call<{ apps: App[] }>(`/api/devices/${encodeURIComponent(id)}/apps`).then((result) => result.apps),
  launch: (id: string, appId: string) => post(`/api/devices/${encodeURIComponent(id)}/launch`, { appId }),
  iconUrl: (id: string, appId: string) =>
    `/api/devices/${encodeURIComponent(id)}/icons/${encodeURIComponent(appId)}`,
};

export type BridgeEvent = { type: "devices"; devices: Device[]; scanned: boolean };

export function openEvents(
  onEvent: (event: BridgeEvent) => void,
  onState: (state: "connecting" | "live" | "down") => void,
): () => void {
  let socket: WebSocket | undefined;
  let retry: number | undefined;
  let closed = false;
  let attempt = 0;

  const connect = () => {
    if (closed) return;
    onState(attempt === 0 ? "connecting" : "down");
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    socket = new WebSocket(`${protocol}//${window.location.host}/ws`);

    socket.addEventListener("open", () => {
      attempt = 0;
      onState("live");
    });

    socket.addEventListener("message", (message) => {
      try {
        onEvent(JSON.parse(String(message.data)) as BridgeEvent);
      } catch {
        /* ignore frames the app does not understand */
      }
    });

    socket.addEventListener("close", () => {
      if (closed) return;
      onState("down");
      attempt += 1;
      retry = window.setTimeout(connect, Math.min(5000, 400 * 2 ** Math.min(attempt, 4)));
    });

    socket.addEventListener("error", () => socket?.close());
  };

  connect();

  return () => {
    closed = true;
    if (retry) window.clearTimeout(retry);
    if (!socket) return;
    if (socket.readyState === WebSocket.CONNECTING) {
      socket.addEventListener("open", () => socket?.close());
      return;
    }
    socket.close();
  };
}
