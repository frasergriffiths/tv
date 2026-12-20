import type { DeviceKind } from "../types.js";

const RULES: { kind: DeviceKind; patterns: RegExp }[] = [
  { kind: "roku", patterns: /roku|ecp/ },
  { kind: "sony", patterns: /bravia|scalarwebapi|sony/ },
  { kind: "samsung", patterns: /samsung|tizen|remotecontrolreceiver/ },
  { kind: "lg", patterns: /webos|lge-|lg electronics|second-screen/ },
  { kind: "philips", patterns: /philips|jointspace/ },
  { kind: "sky", patterns: /bskyb|sky\s?(q|glass|stream)|skyqh|com\.bskyb|udap/ },
  { kind: "vizio", patterns: /vizio|kinoma/ },
];

export interface SsdpIdentity {
  kind: DeviceKind;
  serial?: string;
}

/**
 * Works out which family a set belongs to from its SSDP identity.
 *
 * Order matters: LG mentions "Linux" and Sony mentions "UPnP", so the specific
 * vendor strings are tested before anything generic.
 */
export function classifySsdp(parts: {
  server?: string;
  st?: string;
  usn?: string;
  location?: string;
}): SsdpIdentity {
  const haystack = [parts.server, parts.st, parts.usn, parts.location].filter(Boolean).join(" ").toLowerCase();
  const matched = RULES.find((rule) => rule.patterns.test(haystack));
  const serial = parts.usn?.split("::")[0];
  return { kind: matched?.kind ?? "unsupported", serial: serial && serial.length > 0 ? serial : undefined };
}

export function classifyCast(txt: Record<string, string>): SsdpIdentity {
  const model = (txt.md ?? "").toLowerCase();
  const isTv =
    model.includes("tv") ||
    model.includes("chromecast") ||
    model.includes("google") ||
    model.includes("vizio") ||
    model.includes("shield");
  return { kind: isTv ? "chromecast" : "unsupported", serial: txt.id };
}
