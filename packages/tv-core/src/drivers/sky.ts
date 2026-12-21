import { CHANNEL_KEYS, DIGIT_KEYS, MEDIA_KEYS, NAVIGATION_KEYS, SYSTEM_KEYS, keySet } from "../keys.ts";
import { DeviceError } from "../types.ts";
import type { Capability, DeviceStatus, Driver, DriverHints, Key } from "../types.ts";

/** Sky Q and Sky+ HD boxes listen on this port for remote frames. */
const REMOTE_PORT = 49160;
const LEGACY_PORT = 5900;

const SKY_CODES: Partial<Record<Key, number>> = {
  power: 0,
  select: 1,
  back: 2,
  channel_up: 6,
  channel_down: 7,
  interactive: 8,
  help: 9,
  search: 10,
  home: 11,
  info: 14,
  text: 15,
  up: 16,
  down: 17,
  left: 18,
  right: 19,
  red: 32,
  green: 33,
  yellow: 34,
  blue: 35,
  digit0: 48,
  digit1: 49,
  digit2: 50,
  digit3: 51,
  digit4: 52,
  digit5: 53,
  digit6: 54,
  digit7: 55,
  digit8: 56,
  digit9: 57,
  play: 64,
  pause: 65,
  play_pause: 64,
  stop: 66,
  record: 67,
  fast_forward: 69,
  rewind: 71,
  box_office: 240,
  sky: 241,
};

const SKY_EXTRA_KEYS: readonly Key[] = [
  "record",
  "search",
  "help",
  "text",
  "sky",
  "box_office",
  "interactive",
  "red",
  "green",
  "yellow",
  "blue",
];

function frame(code: number, pressed: boolean): Uint8Array {
  return new Uint8Array([4, pressed ? 1 : 0, 0, 0, 0, 0, 224 + Math.floor(code / 16), code % 16]);
}

/**
 * Presses one button on a Sky box.
 *
 * The box greets with "SKY 000.001" and echoes bytes back while it negotiates.
 * It then sends 24 zero bytes to say it is ready for the key down and key up
 * frames, and closes the connection once they arrive.
 */
function press(host: string, code: number, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let echoLength = 12;
    let settled = false;

    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new DeviceError(message, "unreachable"));
    };

    const timer = setTimeout(() => fail(`${host} did not answer on port ${port}.`), 4000);

    Bun.connect({
      hostname: host,
      port,
      socket: {
        data(socket, data) {
          if (settled) return;
          const bytes = new Uint8Array(data);
          if (bytes.byteLength < 24) {
            socket.write(bytes.subarray(0, echoLength));
            echoLength = 1;
            return;
          }
          settled = true;
          clearTimeout(timer);
          socket.write(frame(code, true));
          socket.write(frame(code, false));
          socket.end();
          resolve();
        },
        error(_socket, error) {
          fail(`${host} refused the remote connection (${error.message}).`);
        },
        connectError(_socket, error) {
          fail(`${host} refused the remote connection (${error.message}).`);
        },
      },
    }).catch((error: Error) => fail(`${host} refused the remote connection (${error.message}).`));
  });
}

export class SkyDriver implements Driver {
  readonly kind = "sky" as const;
  readonly capabilities: Capability[] = ["navigation", "media", "power"];
  readonly keys = keySet(
    NAVIGATION_KEYS,
    MEDIA_KEYS,
    CHANNEL_KEYS,
    SYSTEM_KEYS,
    DIGIT_KEYS,
    SKY_EXTRA_KEYS,
  ).filter((key) => key !== "input" && key !== "exit" && key !== "menu");

  readonly name: string;
  readonly model?: string;

  private readonly host: string;
  private port = REMOTE_PORT;

  constructor(hints: DriverHints) {
    this.host = hints.host;
    this.name = hints.name ?? "Sky";
    this.model = hints.model;
  }

  async status(): Promise<DeviceStatus> {
    return { power: "unknown" };
  }

  async sendKey(key: Key): Promise<void> {
    const code = SKY_CODES[key];
    if (code === undefined) throw new DeviceError(`${this.name} has no ${key} key.`, "unsupported");
    try {
      await press(this.host, code, this.port);
    } catch (error) {
      if (this.port === REMOTE_PORT) {
        this.port = LEGACY_PORT;
        await press(this.host, code, this.port);
        return;
      }
      throw error;
    }
  }

  dispose(): void {}
}
