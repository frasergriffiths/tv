import { JsonChannel } from "../net/channel.ts";
import { CHANNEL_KEYS, DIGIT_KEYS, MEDIA_KEYS, NAVIGATION_KEYS, SYSTEM_KEYS, VOLUME_KEYS, keySet } from "../keys.ts";
import { DeviceError } from "../types.ts";
import type { Capability, DeviceStatus, Driver, DriverHints, Key } from "../types.ts";

const POINTER_BUTTONS: Partial<Record<Key, string>> = {
  up: "UP",
  down: "DOWN",
  left: "LEFT",
  right: "RIGHT",
  select: "ENTER",
  back: "BACK",
  home: "HOME",
  menu: "MENU",
  info: "INFO",
  exit: "EXIT",
  volume_up: "VOLUMEUP",
  volume_down: "VOLUMEDOWN",
  mute: "MUTE",
  channel_up: "CHANNELUP",
  channel_down: "CHANNELDOWN",
  play: "PLAY",
  pause: "PAUSE",
  play_pause: "PLAY",
  stop: "STOP",
  rewind: "REWIND",
  fast_forward: "FASTFORWARD",
  power: "POWER",
  digit0: "0",
  digit1: "1",
  digit2: "2",
  digit3: "3",
  digit4: "4",
  digit5: "5",
  digit6: "6",
  digit7: "7",
  digit8: "8",
  digit9: "9",
};

const MANIFEST = {
  manifestVersion: 1,
  appVersion: "1.0.0",
  signed: {
    created: "20240101",
    appId: "com.capy.tv",
    vendorId: "com.capy",
    localizedAppNames: { "": "tv" },
    localizedVendorNames: { "": "tv" },
    permissions: [
      "CONTROL_INPUT_TEXT",
      "CONTROL_MOUSE_AND_KEYBOARD",
      "READ_INSTALLED_APPS",
      "CONTROL_POWER",
      "READ_CURRENT_CHANNEL",
      "READ_RUNNING_APPS",
      "READ_TV_CURRENT_TIME",
    ],
    serial: "2f930e2d2cfe083771f6893f01310e5d0e726b49",
  },
  permissions: [
    "LAUNCH",
    "CONTROL_AUDIO",
    "CONTROL_POWER",
    "READ_INSTALLED_APPS",
    "CONTROL_INPUT_TEXT",
    "CONTROL_MOUSE_AND_KEYBOARD",
    "READ_TV_CURRENT_TIME",
  ],
};

interface Pending {
  resolve: (payload: Record<string, unknown>) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class LgDriver implements Driver {
  readonly kind = "lg" as const;
  readonly capabilities: Capability[] = ["navigation", "media", "volume", "volume_level", "power", "text", "apps"];
  readonly keys = keySet(NAVIGATION_KEYS, MEDIA_KEYS, VOLUME_KEYS, CHANNEL_KEYS, SYSTEM_KEYS, DIGIT_KEYS);

  readonly name: string;
  readonly model?: string;

  private readonly host: string;
  private readonly storeKey: string;
  private clientKey?: string;
  private registered = false;
  private pairing = false;
  private requestId = 0;
  private pending = new Map<string, Pending>();

  private readonly channel: JsonChannel;
  private pointer?: WebSocket;
  private pointerPromise?: Promise<void>;

  constructor(private readonly hints: DriverHints) {
    this.host = hints.host;
    this.name = hints.name ?? "LG TV";
    this.model = hints.model;
    this.storeKey = `lg:${hints.serial ?? hints.host}`;
    this.clientKey = hints.store?.get(this.storeKey) || undefined;

    this.channel = new JsonChannel({
      url: `ws://${this.host}:3000`,
      label: this.name,
      onMessage: (message) => this.handle(message),
      onClose: () => {
        this.registered = false;
      },
    });
  }

  private handle(message: Record<string, unknown>): void {
    if (message.type === "registered") {
      const payload = message.payload as { "client-key"?: string } | undefined;
      if (payload?.["client-key"]) {
        this.clientKey = payload["client-key"];
        this.hints.store?.set(this.storeKey, payload["client-key"]);
      }
      this.registered = true;
      this.pairing = false;
      return;
    }

    if (message.type !== "response" && message.type !== "error") return;
    const entry = this.pending.get(String(message.id ?? ""));
    if (!entry) return;
    this.pending.delete(String(message.id));
    clearTimeout(entry.timer);

    if (message.type === "error") {
      entry.reject(new DeviceError(`${this.name} rejected the request.`, "failed"));
      return;
    }

    const payload = (message.payload ?? {}) as Record<string, unknown>;
    if (payload.pairingType === "PROMPT") {
      this.pairing = true;
      entry.reject(new DeviceError(`Allow the remote request on ${this.name}, then try again.`, "pairing"));
      return;
    }
    entry.resolve(payload);
  }

  private ask(uri: string, payload: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const id = `req_${this.requestId++}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new DeviceError(`${this.name} did not answer ${uri}.`, "unreachable"));
      }, 6000);
      this.pending.set(id, { resolve, reject, timer });
      this.channel.send({ id, type: "request", uri, payload });
    });
  }

  async connect(): Promise<void> {
    await this.channel.open();
    if (!this.registered) {
      this.channel.send({
        id: `register_${this.requestId++}`,
        type: "register",
        payload: {
          forcePairing: false,
          pairingType: "PROMPT",
          ...(this.clientKey ? { "client-key": this.clientKey } : {}),
          manifest: MANIFEST,
        },
      });
      await Bun.sleep(900);
      this.pairing = !this.registered;
    }
    await this.openPointer();
  }

  private openPointer(): Promise<void> {
    if (this.pointer?.readyState === WebSocket.OPEN) return Promise.resolve();
    if (this.pointerPromise) return this.pointerPromise;

    this.pointerPromise = (async () => {
      const payload = await this.ask("ssap://com.webos.service.networkinput/getPointerInputSocket");
      const url = String(payload.socketPath ?? "");
      if (!url) throw new DeviceError(`${this.name} would not open a remote channel.`, "failed");

      await new Promise<void>((resolve, reject) => {
        const socket = new WebSocket(url);
        const timer = setTimeout(() => {
          socket.close();
          reject(new DeviceError(`${this.name} would not open a remote channel.`, "unreachable"));
        }, 6000);

        socket.addEventListener("open", () => {
          clearTimeout(timer);
          this.pointer = socket;
          resolve();
        });
        socket.addEventListener("error", () => {
          clearTimeout(timer);
          reject(new DeviceError(`${this.name} dropped the remote channel.`, "unreachable"));
        });
      });
    })().finally(() => {
      this.pointerPromise = undefined;
    });

    return this.pointerPromise;
  }

  async status(): Promise<DeviceStatus> {
    if (!this.registered) return { power: "unknown" };
    try {
      const payload = await this.ask("ssap://audio/getVolume");
      const status = payload.volumeStatus as { maxVolume?: number } | undefined;
      return {
        power: "on",
        volume: {
          level: typeof payload.volume === "number" ? payload.volume : undefined,
          max: status?.maxVolume,
          muted: Boolean(payload.muted),
        },
      };
    } catch {
      return { power: "on" };
    }
  }

  async sendKey(key: Key): Promise<void> {
    const button = POINTER_BUTTONS[key];
    if (!button) throw new DeviceError(`${this.name} has no ${key} key.`, "unsupported");
    await this.openPointer();
    this.pointer!.send(`type:button\nname:${button}\n\n`);
  }

  async sendText(text: string): Promise<void> {
    if (!this.registered) throw new DeviceError(`Allow the remote request on ${this.name} to send text.`, "pairing");
    await this.ask("ssap://com.webos.service.ime/insertText", { text, replace: false });
  }

  async setVolume(level: number): Promise<void> {
    await this.ask("ssap://audio/setVolume", { volume: Math.round(level) });
  }

  async setMuted(muted: boolean): Promise<void> {
    await this.ask("ssap://audio/setMute", { mute: muted });
  }

  async setPower(on: boolean): Promise<void> {
    if (on) throw new DeviceError(`${this.name} has to be switched on with its own remote.`, "unsupported");
    await this.ask("ssap://system/turnOff");
  }

  async listApps() {
    if (!this.registered) throw new DeviceError(`Allow the remote request on ${this.name} to list apps.`, "pairing");
    const payload = await this.ask("ssap://com.webos.applicationManager/listLaunchPoints");
    const points = (payload.launchPoints ?? []) as { id?: string; title?: string }[];
    return points
      .filter((point): point is { id: string; title: string } => Boolean(point.id && point.title))
      .map((point) => ({ id: point.id, name: point.title }));
  }

  async launchApp(appId: string): Promise<void> {
    await this.ask("ssap://system.launcher/launch", { id: appId });
  }

  isPairing(): boolean {
    return this.pairing;
  }

  dispose(): void {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new DeviceError("The device was released.", "unreachable"));
    }
    this.pending.clear();
    this.pointer?.close();
    this.channel.close();
  }
}
