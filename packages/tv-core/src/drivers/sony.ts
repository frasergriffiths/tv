import { postJson, request } from "../net/http.ts";
import { CHANNEL_KEYS, DIGIT_KEYS, MEDIA_KEYS, NAVIGATION_KEYS, SYSTEM_KEYS, VOLUME_KEYS, keySet } from "../keys.ts";
import { DeviceError } from "../types.ts";
import type { App, Capability, DeviceStatus, Driver, DriverHints, Key, PowerState } from "../types.ts";
import { normaliseMac, wakeOnLan } from "../net/wol.ts";

/** Codes published by Sony for IRCC-IP, used when the TV will not list its own. */
const FALLBACK_IRCC: Record<string, string> = {
  Power: "AAAAAQAAAAEAAAAVAw==",
  PowerOff: "AAAAAQAAAAEAAAAvAw==",
  Input: "AAAAAQAAAAEAAAAlAw==",
  Home: "AAAAAQAAAAEAAABgAw==",
  Up: "AAAAAQAAAAEAAAB0Aw==",
  Down: "AAAAAQAAAAEAAAB1Aw==",
  Left: "AAAAAQAAAAEAAAA0Aw==",
  Right: "AAAAAQAAAAEAAAAzAw==",
  Confirm: "AAAAAQAAAAEAAABlAw==",
  Return: "AAAAAgAAAJcAAAAjAw==",
  Options: "AAAAAgAAAJcAAAA2Aw==",
  Exit: "AAAAAQAAAAEAAABjAw==",
  Display: "AAAAAQAAAAEAAAA6Aw==",
  VolumeUp: "AAAAAQAAAAEAAAASAw==",
  VolumeDown: "AAAAAQAAAAEAAAATAw==",
  Mute: "AAAAAQAAAAEAAAAUAw==",
  ChannelUp: "AAAAAQAAAAEAAAAQAw==",
  ChannelDown: "AAAAAQAAAAEAAAARAw==",
  Play: "AAAAAgAAAJcAAAAaAw==",
  Pause: "AAAAAgAAAJcAAAAZAw==",
  Stop: "AAAAAgAAAJcAAAAYAw==",
  Prev: "AAAAAgAAAJcAAAA8Aw==",
  Next: "AAAAAgAAAJcAAAA9Aw==",
  Num0: "AAAAAQAAAAEAAAAJAw==",
  Num1: "AAAAAQAAAAEAAAAAAw==",
  Num2: "AAAAAQAAAAEAAAABAw==",
  Num3: "AAAAAQAAAAEAAAACAw==",
  Num4: "AAAAAQAAAAEAAAADAw==",
  Num5: "AAAAAQAAAAEAAAAEAw==",
  Num6: "AAAAAQAAAAEAAAAFAw==",
  Num7: "AAAAAQAAAAEAAAAGAw==",
  Num8: "AAAAAQAAAAEAAAAHAw==",
  Num9: "AAAAAQAAAAEAAAAIAw==",
};

const BRAVIA_FOR_KEY: Partial<Record<Key, string[]>> = {
  up: ["Up"],
  down: ["Down"],
  left: ["Left"],
  right: ["Right"],
  select: ["Confirm"],
  back: ["Return", "Back"],
  home: ["Home"],
  menu: ["Options"],
  info: ["Display"],
  exit: ["Exit"],
  volume_up: ["VolumeUp"],
  volume_down: ["VolumeDown"],
  mute: ["Mute"],
  channel_up: ["ChannelUp"],
  channel_down: ["ChannelDown"],
  play: ["Play"],
  pause: ["Pause"],
  play_pause: ["Play"],
  stop: ["Stop"],
  rewind: ["Rewind"],
  fast_forward: ["Forward", "FlashPlus"],
  power: ["Power"],
  input: ["Input"],
  digit0: ["Num0"],
  digit1: ["Num1"],
  digit2: ["Num2"],
  digit3: ["Num3"],
  digit4: ["Num4"],
  digit5: ["Num5"],
  digit6: ["Num6"],
  digit7: ["Num7"],
  digit8: ["Num8"],
  digit9: ["Num9"],
};

interface RpcResponse {
  result?: unknown;
  error?: unknown;
}

export class SonyDriver implements Driver {
  readonly kind = "sony" as const;
  readonly capabilities: Capability[] = ["navigation", "media", "volume", "volume_level", "power", "power_on", "apps"];
  readonly keys = keySet(NAVIGATION_KEYS, MEDIA_KEYS, VOLUME_KEYS, CHANNEL_KEYS, SYSTEM_KEYS, DIGIT_KEYS);

  readonly name: string;
  readonly model?: string;

  private readonly origin: string;
  private readonly host: string;
  private readonly pin?: string;
  private readonly store?: DriverHints["store"];
  private codes?: Map<string, string>;
  private icons = new Map<string, string>();
  private mac?: string;
  private rpcId = 1;

  constructor(hints: DriverHints) {
    this.host = hints.host;
    this.origin = `http://${hints.host}`;
    this.name = hints.name ?? "Bravia";
    this.model = hints.model;
    this.store = hints.store;
    this.pin = hints.store?.get(`sony:${hints.host}`);
    this.mac = normaliseMac(hints.store?.get(`sony:${hints.host}:mac`));
  }

  private headers(): Record<string, string> {
    return this.pin ? { "X-Auth-PSK": this.pin } : {};
  }

  private async rpc(service: string, method: string, params: unknown[], version = "1.0"): Promise<unknown> {
    const { body, status } = await postJson(
      `${this.origin}/sony/${service}`,
      { method, params, id: this.rpcId++, version },
      { headers: this.headers(), timeoutMs: 4000, label: this.name },
    );
    if (status >= 400) {
      throw new DeviceError(`${this.name} rejected ${method}. If the TV has a PIN set, add it in the device settings.`, "unauthorised");
    }
    const parsed = JSON.parse(body) as RpcResponse;
    if (parsed.error) {
      const detail = JSON.stringify(parsed.error);
      throw new DeviceError(`${this.name} rejected ${method} (${detail}).`, "failed");
    }
    return parsed.result;
  }

  private async irccTable(): Promise<Map<string, string>> {
    if (this.codes) return this.codes;
    const table = new Map<string, string>(Object.entries(FALLBACK_IRCC));
    try {
      const result = (await this.rpc("system", "getRemoteControllerInfo", [])) as [unknown, { name: string; value: string }[]];
      const list = Array.isArray(result) ? result[1] : undefined;
      if (Array.isArray(list)) {
        for (const entry of list) {
          if (entry?.name && entry?.value) table.set(entry.name, entry.value);
        }
      }
    } catch {
      /* the published codes are enough to drive the basics */
    }
    this.codes = table;
    return table;
  }

  async status(): Promise<DeviceStatus> {
    const status = (await this.rpc("system", "getPowerStatus", [])) as [{ status: string }];
    const power: PowerState = status?.[0]?.status === "active" ? "on" : "standby";
    let volume: DeviceStatus["volume"];
    if (power === "on") {
      try {
        const info = (await this.rpc("audio", "getVolumeInformation", [])) as [
          { target: string; volume: number; mute: boolean; maxVolume: number }[],
        ];
        const speaker = info?.[0]?.find((entry) => entry.target === "speaker") ?? info?.[0]?.[0];
        if (speaker) volume = { level: speaker.volume, max: speaker.maxVolume, muted: speaker.mute };
      } catch {
        /* some models gate volume behind auth */
      }
    }
    return { power, volume };
  }

  async sendKey(key: Key): Promise<void> {
    const names = BRAVIA_FOR_KEY[key];
    if (!names) throw new DeviceError(`${this.name} has no ${key} key.`, "unsupported");
    const table = await this.irccTable();
    const code = names.map((name) => table.get(name)).find(Boolean);
    if (!code) throw new DeviceError(`${this.name} does not report a code for ${key}.`, "unsupported");

    const body = `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:X_SendIRCC xmlns:u="urn:schemas-sony-com:service:IRCC:1"><IRCCCode>${code}</IRCCCode></u:X_SendIRCC></s:Body></s:Envelope>`;
    await request(`${this.origin}/sony/IRCC`, {
      method: "POST",
      headers: {
        "Content-Type": 'text/xml; charset=UTF-8',
        SOAPACTION: '"urn:schemas-sony-com:service:IRCC:1#X_SendIRCC"',
        ...this.headers(),
      },
      body,
      timeoutMs: 4000,
      label: this.name,
    });
  }

  async setVolume(level: number): Promise<void> {
    await this.rpc("audio", "setAudioVolume", [{ target: "speaker", volume: String(Math.round(level)) }]);
  }

  async setMuted(muted: boolean): Promise<void> {
    await this.rpc("audio", "setAudioMute", [{ status: muted }]);
  }

  async setPower(on: boolean): Promise<void> {
    if (!on) {
      await this.rpc("system", "setPowerStatus", [{ status: "standby" }]);
      return;
    }
    try {
      await this.rpc("system", "setPowerStatus", [{ status: "active" }]);
      return;
    } catch {
      if (!this.mac) throw new DeviceError(`${this.name} is in standby. Turn on "Remote start" on the TV so it can be woken.`, "failed");
      await wakeOnLan(this.mac);
    }
  }

  async listApps(): Promise<App[]> {
    const result = (await this.rpc("appControl", "getApplicationList", [])) as [
      { title: string; uri: string; icon?: string }[],
    ];
    const list = Array.isArray(result?.[0]) ? result[0] : [];
    this.icons.clear();
    for (const entry of list) {
      if (entry.uri && entry.icon) this.icons.set(entry.uri, entry.icon);
    }
    return list.map((entry) => ({ id: entry.uri, name: entry.title })).filter((entry) => entry.id && entry.name);
  }

  async appIcon(appId: string): Promise<{ data: Uint8Array; type: string } | undefined> {
    const url = this.icons.get(appId);
    if (!url) return undefined;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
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
    await this.rpc("appControl", "setActiveApp", [{ uri: appId }]);
  }

  /** Caches the MAC so a set in standby can be woken later. */
  async rememberMac(): Promise<void> {
    try {
      const info = (await this.rpc("system", "getSystemInformation", [])) as [{ macAddr?: string }];
      const mac = normaliseMac(info?.[0]?.macAddr);
      if (mac) {
        this.mac = mac;
        this.store?.set(`sony:${this.host}:mac`, mac);
      }
    } catch {
      /* the MAC is only a convenience */
    }
  }

  dispose(): void {}
}
