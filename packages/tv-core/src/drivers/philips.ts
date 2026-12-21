import { postJson, request } from "../net/http.ts";
import { CHANNEL_KEYS, DIGIT_KEYS, MEDIA_KEYS, NAVIGATION_KEYS, SYSTEM_KEYS, VOLUME_KEYS, keySet } from "../keys.ts";
import { DeviceError } from "../types.ts";
import type { Capability, DeviceStatus, Driver, DriverHints, Key } from "../types.ts";

const PHILIPS_KEYS: Partial<Record<Key, string>> = {
  up: "CursorUp",
  down: "CursorDown",
  left: "CursorLeft",
  right: "CursorRight",
  select: "Confirm",
  back: "Back",
  home: "Home",
  menu: "Options",
  info: "Info",
  exit: "Back",
  volume_up: "VolumeUp",
  volume_down: "VolumeDown",
  mute: "Mute",
  channel_up: "ChannelStepUp",
  channel_down: "ChannelStepDown",
  play: "Play",
  pause: "Pause",
  play_pause: "PlayPause",
  stop: "Stop",
  rewind: "Rewind",
  fast_forward: "FastForward",
  power: "Standby",
  input: "Source",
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

export class PhilipsDriver implements Driver {
  readonly kind = "philips" as const;
  readonly capabilities: Capability[] = ["navigation", "media", "volume", "volume_level", "power", "text"];
  readonly keys = keySet(NAVIGATION_KEYS, MEDIA_KEYS, VOLUME_KEYS, CHANNEL_KEYS, SYSTEM_KEYS, DIGIT_KEYS);

  readonly name: string;
  readonly model?: string;

  private readonly origin: string;
  private apiVersion = 6;

  constructor(hints: DriverHints) {
    this.origin = `http://${hints.host}:1925`;
    this.name = hints.name ?? "Philips TV";
    this.model = hints.model;
  }

  private url(path: string): string {
    return `${this.origin}/${this.apiVersion}/${path}`;
  }

  private async ensureVersion(): Promise<void> {
    for (const version of [this.apiVersion, 5, 4]) {
      try {
        const { status } = await request(`${this.origin}/${version}/system`, { timeoutMs: 2500, label: this.name });
        if (status < 400) {
          this.apiVersion = version;
          return;
        }
      } catch {
        /* try the next API version */
      }
    }
  }

  async status(): Promise<DeviceStatus> {
    await this.ensureVersion();
    try {
      const { body } = await request(this.url("audio/volume"), { timeoutMs: 2500, label: this.name });
      const parsed = JSON.parse(body) as { current?: number; max?: number; muted?: boolean };
      return {
        power: "on",
        volume: { level: parsed.current, max: parsed.max, muted: parsed.muted },
      };
    } catch {
      return { power: "unknown" };
    }
  }

  async sendKey(key: Key): Promise<void> {
    const name = PHILIPS_KEYS[key];
    if (!name) throw new DeviceError(`${this.name} has no ${key} key.`, "unsupported");
    await this.ensureVersion();
    await postJson(this.url("input/key"), { key: name }, { timeoutMs: 3000, label: this.name });
  }

  async sendText(text: string): Promise<void> {
    await this.ensureVersion();
    await postJson(this.url("input/text"), { text }, { timeoutMs: 3000, label: this.name });
  }

  async setVolume(level: number): Promise<void> {
    await this.ensureVersion();
    await postJson(this.url("audio/volume"), { current: Math.round(level) }, { timeoutMs: 3000, label: this.name });
  }

  async setMuted(muted: boolean): Promise<void> {
    await this.ensureVersion();
    await postJson(this.url("audio/volume"), { muted }, { timeoutMs: 3000, label: this.name });
  }

  dispose(): void {}
}
