import type { Key } from "./types.js";

export const NAVIGATION_KEYS = ["up", "down", "left", "right", "select", "back", "home"] as const;

export const MEDIA_KEYS = ["play", "pause", "play_pause", "stop", "rewind", "fast_forward"] as const;

export const VOLUME_KEYS = ["volume_up", "volume_down", "mute"] as const;

export const CHANNEL_KEYS = ["channel_up", "channel_down"] as const;

export const SYSTEM_KEYS = ["power", "input", "info", "exit", "menu"] as const;

export const DIGIT_KEYS = [
  "digit0",
  "digit1",
  "digit2",
  "digit3",
  "digit4",
  "digit5",
  "digit6",
  "digit7",
  "digit8",
  "digit9",
] as const;

export function keySet(...groups: (readonly Key[])[]): Key[] {
  return groups.flat().filter((key, index, all) => all.indexOf(key) === index);
}
