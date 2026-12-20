import { request } from "../net/http.ts";
import { xmlElements, xmlFields } from "../net/xml.ts";
import { CHANNEL_KEYS, DIGIT_KEYS, MEDIA_KEYS, NAVIGATION_KEYS, SYSTEM_KEYS, VOLUME_KEYS, keySet } from "../keys.ts";
import type { Capability, DeviceStatus, Driver, DriverHints, Key, PowerState } from "../types.ts";

const ECP_KEYS: Partial<Record<Key, string>> = {
  up: "Up",
  down: "Down",
  left: "Left",
  right: "Right",
  select: "Select",
  back: "Back",
  home: "Home",
  menu: "Info",
  info: "Info",
  exit: "Home",
  volume_up: "VolumeUp",
  volume_down: "VolumeDown",
  mute: "VolumeMute",
  channel_up: "ChannelUp",
  channel_down: "ChannelDown",
  play: "Play",
  pause: "Play",
  play_pause: "Play",
  stop: "Back",
  rewind: "Rev",
  fast_forward: "Fwd",
  power: "Power",
  digit0: "Lit_0",
  digit1: "Lit_1",
  digit2: "Lit_2",
  digit3: "Lit_3",
  digit4: "Lit_4",
  digit5: "Lit_5",
  digit6: "Lit_6",
  digit7: "Lit_7",
  digit8: "Lit_8",
  digit9: "Lit_9",
};

const ECP_PORT = 8060;

function readPower(mode: string | undefined): PowerState {
  if (!mode) return "unknown";
  if (mode === "PowerOn") return "on";
  if (mode === "PowerOff" || mode === "Headless" || mode === "DisplayOff") return "standby";
  return "unknown";
}

export class RokuDriver implements Driver {
  readonly kind = "roku" as const;
  readonly capabilities: Capability[] = ["navigation", "media", "volume", "power", "text", "apps"];
  readonly keys = keySet(NAVIGATION_KEYS, MEDIA_KEYS, VOLUME_KEYS, CHANNEL_KEYS, SYSTEM_KEYS, DIGIT_KEYS).filter(
    (key) => key !== "input",
  );

  readonly name: string;
  readonly model?: string;
  private readonly base: string;

  constructor(hints: DriverHints) {
    this.base = `http://${hints.host}:${hints.port ?? ECP_PORT}`;
    this.name = hints.name ?? "Roku";
    this.model = hints.model;
  }

  async status(): Promise<DeviceStatus> {
    const { body } = await request(`${this.base}/query/device-info`, { timeoutMs: 2500, label: this.name });
    const fields = xmlFields(body);
    return { power: readPower(fields["power-mode"]) };
  }

  async sendKey(key: Key): Promise<void> {
    const name = ECP_KEYS[key];
    if (!name) throw new Error(`Roku remotes have no ${key} key.`);
    await request(`${this.base}/keypress/${name}`, { method: "POST", timeoutMs: 2500, label: this.name });
  }

  async sendText(text: string): Promise<void> {
    for (const character of text) {
      const name = character === " " ? "Lit_%20" : `Lit_${encodeURIComponent(character)}`;
      await request(`${this.base}/keypress/${name}`, { method: "POST", timeoutMs: 2500, label: this.name });
      await Bun.sleep(40);
    }
  }

  async listApps() {
    const { body } = await request(`${this.base}/query/apps`, { timeoutMs: 3000, label: this.name });
    return xmlElements(body, "app")
      .map((element) => ({ id: element.id ?? "", name: element["#text"] ?? "" }))
      .filter((app) => app.id !== "" && app.name !== "");
  }

  async appIcon(appId: string): Promise<{ data: Uint8Array; type: string } | undefined> {
    try {
      const response = await fetch(`${this.base}/query/icon/${encodeURIComponent(appId)}`, {
        signal: AbortSignal.timeout(2500),
      });
      if (!response.ok) return undefined;
      return {
        data: new Uint8Array(await response.arrayBuffer()),
        type: response.headers.get("content-type") ?? "image/png",
      };
    } catch {
      return undefined;
    }
  }

  async launchApp(appId: string): Promise<void> {
    await request(`${this.base}/launch/${encodeURIComponent(appId)}`, {
      method: "POST",
      timeoutMs: 3000,
      label: this.name,
    });
  }

  dispose(): void {}
}
