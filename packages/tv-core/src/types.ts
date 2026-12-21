export type DeviceKind =
  | "roku"
  | "samsung"
  | "lg"
  | "sony"
  | "philips"
  | "sky"
  | "chromecast"
  | "vizio"
  | "unsupported";

export type PowerState = "on" | "standby" | "unknown";

export type Digit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export type Key =
  | "up"
  | "down"
  | "left"
  | "right"
  | "select"
  | "back"
  | "home"
  | "menu"
  | "info"
  | "exit"
  | "volume_up"
  | "volume_down"
  | "mute"
  | "channel_up"
  | "channel_down"
  | "play"
  | "pause"
  | "play_pause"
  | "stop"
  | "rewind"
  | "fast_forward"
  | "record"
  | "search"
  | "help"
  | "text"
  | "sky"
  | "box_office"
  | "interactive"
  | "red"
  | "green"
  | "yellow"
  | "blue"
  | "power"
  | "input"
  | `digit${Digit}`;

export type Capability =
  | "navigation"
  | "media"
  | "volume"
  | "volume_level"
  | "power"
  | "power_on"
  | "text"
  | "apps";

export interface App {
  id: string;
  name: string;
}

export interface Device {
  id: string;
  name: string;
  kind: DeviceKind;
  model?: string;
  host: string;
  port?: number;
  power: PowerState;
  controllable: boolean;
  capabilities: Capability[];
  keys: Key[];
  volume?: VolumeState;
  discoveredBy: ("ssdp" | "mdns" | "manual")[];
  lastSeen: number;
  pairing?: boolean;
  note?: string;
}

export interface VolumeState {
  level?: number;
  max?: number;
  muted?: boolean;
}

export interface DeviceStatus {
  power?: PowerState;
  volume?: VolumeState;
  app?: string;
}

export interface Driver {
  readonly kind: DeviceKind;
  readonly capabilities: Capability[];
  readonly keys: readonly Key[];
  status(): Promise<DeviceStatus>;
  sendKey(key: Key): Promise<void>;
  sendText?(text: string): Promise<void>;
  listApps?(): Promise<App[]>;
  launchApp?(appId: string): Promise<void>;
  appIcon?(appId: string): Promise<{ data: Uint8Array; type: string } | undefined>;
  setVolume?(level: number): Promise<void>;
  setMuted?(muted: boolean): Promise<void>;
  setPower?(on: boolean): Promise<void>;
  /** Called when the UI selects this device, so lazily connected drivers can connect. */
  connect?(): Promise<void>;
  dispose(): void;
}

export interface CredentialStore {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
}

export interface DriverHints {
  host: string;
  port?: number;
  name?: string;
  model?: string;
  serial?: string;
  ssdpHeaders?: Record<string, string>;
  txt?: Record<string, string>;
  store?: CredentialStore;
}

export class DeviceError extends Error {
  constructor(
    message: string,
    readonly code: "unreachable" | "unauthorised" | "pairing" | "unsupported" | "failed",
  ) {
    super(message);
    this.name = "DeviceError";
  }
}

export const KEY_LABELS: Record<Key, string> = {
  up: "Up",
  down: "Down",
  left: "Left",
  right: "Right",
  select: "Select",
  back: "Back",
  home: "Home",
  menu: "Menu",
  info: "Info",
  exit: "Exit",
  volume_up: "Volume up",
  volume_down: "Volume down",
  mute: "Mute",
  channel_up: "Channel up",
  channel_down: "Channel down",
  play: "Play",
  pause: "Pause",
  play_pause: "Play or pause",
  stop: "Stop",
  rewind: "Rewind",
  fast_forward: "Fast forward",
  record: "Record",
  search: "Search",
  help: "Help",
  text: "Text",
  sky: "Sky",
  box_office: "Box office",
  interactive: "Interactive",
  red: "Red",
  green: "Green",
  yellow: "Yellow",
  blue: "Blue",
  power: "Power",
  input: "Input",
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
