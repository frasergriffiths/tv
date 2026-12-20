import { RokuDriver } from "./roku.ts";
import { SamsungDriver } from "./samsung.ts";
import { SonyDriver } from "./sony.ts";
import { LgDriver } from "./lg.ts";
import { PhilipsDriver } from "./philips.ts";
import { SkyDriver } from "./sky.ts";
import { CastDriver } from "./cast.ts";
import type { DeviceKind, Driver, DriverHints } from "../types.ts";

export function createDriver(kind: DeviceKind, hints: DriverHints): Driver | undefined {
  switch (kind) {
    case "roku":
      return new RokuDriver(hints);
    case "samsung":
      return new SamsungDriver(hints);
    case "sony":
      return new SonyDriver(hints);
    case "lg":
      return new LgDriver(hints);
    case "philips":
      return new PhilipsDriver(hints);
    case "sky":
      return new SkyDriver(hints);
    case "chromecast":
      return new CastDriver(hints);
    default:
      return undefined;
  }
}

export const KIND_NAMES: Record<DeviceKind, string> = {
  roku: "Roku",
  samsung: "Samsung",
  lg: "LG",
  sony: "Sony",
  philips: "Philips",
  sky: "Sky",
  chromecast: "Cast",
  vizio: "Vizio",
  unsupported: "Unknown",
};
