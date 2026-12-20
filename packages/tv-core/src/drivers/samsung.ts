import { JsonChannel, encodeBase64 } from "../net/channel.ts";
import { readJson } from "../net/http.ts";
import { CHANNEL_KEYS, DIGIT_KEYS, MEDIA_KEYS, NAVIGATION_KEYS, SYSTEM_KEYS, VOLUME_KEYS, keySet } from "../keys.ts";
import { DeviceError } from "../types.ts";
import type { Capability, DeviceStatus, Driver, DriverHints, Key, PowerState } from "../types.ts";

const TIZEN_KEYS: Partial<Record<Key, string>> = {
  up: "KEY_UP",
  down: "KEY_DOWN",
  left: "KEY_LEFT",
  right: "KEY_RIGHT",
  select: "KEY_ENTER",
  back: "KEY_RETURN",
  home: "KEY_HOME",
  menu: "KEY_MENU",
  info: "KEY_INFO",
  exit: "KEY_EXIT",
  volume_up: "KEY_VOLUP",
  volume_down: "KEY_VOLDOWN",
  mute: "KEY_MUTE",
  channel_up: "KEY_CHUP",
  channel_down: "KEY_CHDOWN",
  play: "KEY_PLAY",
  pause: "KEY_PAUSE",
  play_pause: "KEY_PLAY_BACK",
  stop: "KEY_STOP",
  rewind: "KEY_REWIND",
  fast_forward: "KEY_FF",
  power: "KEY_POWER",
  input: "KEY_SOURCE",
  digit0: "KEY_0",
  digit1: "KEY_1",
  digit2: "KEY_2",
  digit3: "KEY_3",
  digit4: "KEY_4",
  digit5: "KEY_5",
  digit6: "KEY_6",
  digit7: "KEY_7",
  digit8: "KEY_8",
  digit9: "KEY_9",
};

const APP_NAME = "tv";
const PORT = 8001;

export class SamsungDriver implements Driver {
  readonly kind = "samsung" as const;
  readonly capabilities: Capability[] = ["navigation", "media", "volume", "power", "text"];
  readonly keys = keySet(NAVIGATION_KEYS, MEDIA_KEYS, VOLUME_KEYS, CHANNEL_KEYS, SYSTEM_KEYS, DIGIT_KEYS);

  readonly name: string;
  readonly model?: string;

  private readonly host: string;
  private readonly storeKey: string;
  private readonly channel: JsonChannel;
  private token?: string;
  private authorised = false;
  private pairing = false;

  constructor(private readonly hints: DriverHints) {
    this.host = hints.host;
    this.name = hints.name ?? "Samsung TV";
    this.model = hints.model;
    this.storeKey = `samsung:${hints.serial ?? hints.host}`;
    this.token = hints.store?.get(this.storeKey);

    this.channel = new JsonChannel({
      url: this.url(),
      label: this.name,
      onMessage: (message) => this.handle(message),
    });
  }

  private url(): string {
    const params = new URLSearchParams({ name: encodeBase64(APP_NAME) });
    if (this.token) params.set("token", this.token);
    return `wss://${this.host}:${PORT}/api/v2/channels/samsung.remote.control?${params.toString()}`;
  }

  private handle(message: Record<string, unknown>): void {
    if (message.event === "ms.channel.connect") {
      this.authorised = true;
      this.pairing = false;
      const data = message.data as { token?: string } | undefined;
      if (data?.token && data.token !== "undefined") {
        this.token = data.token;
        this.hints.store?.set(this.storeKey, data.token);
      }
      return;
    }
    if (message.event === "ms.channel.unauthorized") {
      this.authorised = false;
      this.pairing = false;
      this.token = undefined;
      this.hints.store?.set(this.storeKey, "");
    }
  }

  connect(): Promise<void> {
    return this.channel.open();
  }

  async status(): Promise<DeviceStatus> {
    const info = await readJson<{ device?: { powerState?: string } }>(`http://${this.host}:${PORT}/api/v2/`, {
      timeoutMs: 2500,
      label: this.name,
    });
    const state = info.device?.powerState;
    const power: PowerState = state === "on" ? "on" : state === "standby" ? "standby" : "unknown";
    return { power };
  }

  async sendKey(key: Key): Promise<void> {
    const command = TIZEN_KEYS[key];
    if (!command) throw new DeviceError(`${this.name} has no ${key} key.`, "unsupported");
    await this.channel.open();
    if (!this.authorised) {
      this.pairing = true;
      throw new DeviceError(`Allow the connection prompt on ${this.name}, then press the key again.`, "pairing");
    }
    this.channel.send({
      method: "ms.remote.control",
      params: { Cmd: "Click", DataOfCmd: command, Option: "false", TypeOfRemote: "SendRemoteKey" },
    });
  }

  async sendText(text: string): Promise<void> {
    await this.channel.open();
    this.channel.send({
      method: "ms.remote.control",
      params: {
        Cmd: encodeBase64(text),
        DataOfCmd: "base64",
        TypeOfRemote: "SendInputString",
      },
    });
  }

  isPairing(): boolean {
    return this.pairing;
  }

  dispose(): void {
    this.channel.close();
  }
}
