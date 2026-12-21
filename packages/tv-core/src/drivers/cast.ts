import { MEDIA_KEYS, VOLUME_KEYS, keySet } from "../keys.ts";
import { DeviceError } from "../types.ts";
import type { Capability, DeviceStatus, Driver, DriverHints, Key } from "../types.ts";
import { decodeCastFrames, encodeCastFrame } from "./cast-protobuf.ts";

const NS_CONNECTION = "urn:x-cast:com.google.cast.tp.connection";
const NS_HEARTBEAT = "urn:x-cast:com.google.cast.tp.heartbeat";
const NS_RECEIVER = "urn:x-cast:com.google.cast.receiver";
const NS_MEDIA = "urn:x-cast:com.google.cast.media";

const SENDER = "sender-0";
const RECEIVER = "receiver-0";

interface CastSession {
  displayName: string;
  transportId: string;
  mediaSessionId?: number;
  playerState?: string;
  currentTime?: number;
}

/**
 * Drives a Cast-enabled screen over the CASTV2 channel.
 *
 * Cast cannot switch a set on or off, so power stays with the set's own remote
 * and the manifest says so.
 */
export class CastDriver implements Driver {
  readonly kind = "chromecast" as const;
  readonly capabilities: Capability[] = ["volume", "volume_level", "media"];
  readonly keys = keySet(VOLUME_KEYS, MEDIA_KEYS);

  readonly name: string;
  readonly model?: string;

  private readonly host: string;
  private socket?: WebSocket;
  private opening?: Promise<void>;
  private sessions = new Map<string, CastSession>();
  private volume?: { level: number; muted: boolean };
  private requestId = 1;
  private heartbeat?: ReturnType<typeof setInterval>;

  constructor(hints: DriverHints) {
    this.host = hints.host;
    this.name = hints.name ?? "Cast";
    this.model = hints.model;
  }

  private send(destinationId: string, namespace: string, payload: unknown): void {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    this.socket.send(encodeCastFrame({ sourceId: SENDER, destinationId, namespace, payload }));
  }

  async connect(): Promise<void> {
    if (this.socket?.readyState === WebSocket.OPEN) return;
    if (this.opening) return this.opening;

    this.opening = new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(`wss://${this.host}:8009`, {
        tls: { rejectUnauthorized: false },
      } as unknown as string[]);
      socket.binaryType = "arraybuffer";

      const timer = setTimeout(() => {
        socket.close();
        reject(new DeviceError(`${this.name} would not open a Cast channel.`, "unreachable"));
      }, 7000);

      socket.addEventListener("open", () => {
        clearTimeout(timer);
        this.socket = socket;
        this.send(RECEIVER, NS_CONNECTION, { type: "CONNECT" });
        this.send(RECEIVER, NS_RECEIVER, { type: "GET_STATUS", requestId: this.requestId++ });
        this.heartbeat = setInterval(() => this.send(RECEIVER, NS_HEARTBEAT, { type: "PING" }), 5000);
        setTimeout(resolve, 350);
      });

      socket.addEventListener("message", (event) => {
        const buffer =
          event.data instanceof ArrayBuffer
            ? new Uint8Array(event.data)
            : typeof event.data === "string"
              ? new TextEncoder().encode(event.data)
              : new Uint8Array(0);
        for (const frame of decodeCastFrames(buffer)) this.handle(frame);
      });

      socket.addEventListener("close", () => {
        this.socket = undefined;
        this.opening = undefined;
        if (this.heartbeat) clearInterval(this.heartbeat);
      });

      socket.addEventListener("error", () => {
        clearTimeout(timer);
        if (!this.socket) {
          reject(new DeviceError(`${this.name} dropped the Cast channel.`, "unreachable"));
        }
      });
    });

    return this.opening;
  }

  private handle(frame: { namespace: string; payload: unknown }): void {
    const payload = frame.payload as Record<string, unknown> | undefined;
    if (!payload) return;
    if (payload.type === "MEDIA_STATUS") {
      this.applyMediaStatus(payload);
      return;
    }
    if (frame.namespace === NS_RECEIVER && payload.type === "RECEIVER_STATUS") {
      this.applyReceiverStatus(payload);
    }
  }

  private applyReceiverStatus(payload: Record<string, unknown>): void {
    const status = payload.status as
      | {
          volume?: { level?: number; muted?: boolean };
          applications?: { appId?: string; displayName?: string; transportId?: string }[];
        }
      | undefined;

    if (status?.volume) {
      this.volume = { level: status.volume.level ?? 0, muted: Boolean(status.volume.muted) };
    }

    const seen = new Set<string>();
    for (const app of status?.applications ?? []) {
      if (!app.transportId) continue;
      seen.add(app.transportId);
      const existing = this.sessions.get(app.transportId);
      if (existing) {
        existing.displayName = app.displayName ?? existing.displayName;
        continue;
      }
      this.sessions.set(app.transportId, {
        displayName: app.displayName ?? "Cast",
        transportId: app.transportId,
      });
      this.send(app.transportId, NS_CONNECTION, { type: "CONNECT" });
      this.send(app.transportId, NS_MEDIA, { type: "GET_STATUS", requestId: this.requestId++ });
    }

    for (const transportId of [...this.sessions.keys()]) {
      if (!seen.has(transportId)) this.sessions.delete(transportId);
    }
  }

  private applyMediaStatus(payload: Record<string, unknown>): void {
    const statuses = (payload.status ?? []) as { mediaSessionId?: number; playerState?: string; currentTime?: number }[];
    const first = statuses[0];
    if (!first) return;
    for (const session of this.sessions.values()) {
      session.mediaSessionId = first.mediaSessionId;
      session.playerState = first.playerState;
      session.currentTime = first.currentTime;
    }
  }

  private activeSession(): CastSession | undefined {
    return [...this.sessions.values()].find((session) => session.mediaSessionId !== undefined);
  }

  async status(): Promise<DeviceStatus> {
    await this.connect();
    this.send(RECEIVER, NS_RECEIVER, { type: "GET_STATUS", requestId: this.requestId++ });
    await Bun.sleep(220);
    return {
      power: "unknown",
      volume: this.volume
        ? { level: Math.round((this.volume.level ?? 0) * 100), max: 100, muted: this.volume.muted }
        : undefined,
      app: [...this.sessions.values()][0]?.displayName,
    };
  }

  private async setLevel(level: number): Promise<void> {
    await this.connect();
    const clamped = Math.min(1, Math.max(0, level));
    this.send(RECEIVER, NS_RECEIVER, {
      type: "SET_VOLUME",
      volume: { level: Math.round(clamped * 100) / 100 },
      requestId: this.requestId++,
    });
  }

  async setVolume(level: number): Promise<void> {
    await this.setLevel(level / 100);
  }

  async setMuted(muted: boolean): Promise<void> {
    await this.connect();
    this.send(RECEIVER, NS_RECEIVER, { type: "SET_VOLUME", volume: { muted }, requestId: this.requestId++ });
  }

  async sendKey(key: Key): Promise<void> {
    await this.connect();
    const current = this.volume?.level ?? 0;

    if (key === "volume_up") return this.setLevel(current + 0.05);
    if (key === "volume_down") return this.setLevel(current - 0.05);
    if (key === "mute") return this.setMuted(!(this.volume?.muted ?? false));

    const session = this.activeSession();
    if (!session || session.mediaSessionId === undefined) {
      throw new DeviceError(`Nothing is casting to ${this.name} right now.`, "unsupported");
    }

    const action = key === "play" || key === "play_pause" ? "PLAY" : key === "pause" ? "PAUSE" : key === "stop" ? "STOP" : undefined;
    if (action) {
      this.send(session.transportId, NS_MEDIA, {
        type: action,
        mediaSessionId: session.mediaSessionId,
        requestId: this.requestId++,
      });
      return;
    }

    if (key === "rewind" || key === "fast_forward") {
      this.send(session.transportId, NS_MEDIA, {
        type: "SEEK",
        mediaSessionId: session.mediaSessionId,
        currentTime: Math.max(0, (session.currentTime ?? 0) + (key === "rewind" ? -10 : 10)),
        requestId: this.requestId++,
      });
      return;
    }

    throw new DeviceError(`${this.name} cannot send ${key} over Cast.`, "unsupported");
  }

  dispose(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.socket?.close();
    this.socket = undefined;
    this.sessions.clear();
  }
}
