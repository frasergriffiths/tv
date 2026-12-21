import type { Device } from "@tv/core";

const KIND_LABELS: Record<Device["kind"], string> = {
  roku: "Roku",
  samsung: "Samsung",
  lg: "LG",
  sony: "Sony",
  philips: "Philips",
  sky: "Sky",
  chromecast: "Cast",
  vizio: "Vizio",
  unsupported: "TV",
};

export function kindLabel(device: Pick<Device, "kind">): string {
  return KIND_LABELS[device.kind] ?? "TV";
}

export function powerLabel(device: Device): string | null {
  if (device.power === "on") return device.capabilities.includes("text") ? "On" : "Ready";
  if (device.power === "standby") return "Standby";
  return null;
}

export function address(device: Device): string {
  return device.port ? `${device.host}:${device.port}` : device.host;
}

export function deviceMeta(device: Device): string {
  return `${kindLabel(device)} at ${address(device)}`;
}

export const KEY_LABELS = {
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
} as const;
