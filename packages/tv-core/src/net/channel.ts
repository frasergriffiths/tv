import { DeviceError } from "../types.ts";

export interface ChannelOptions {
  url: string;
  label?: string;
  /** TV control channels use self-signed certificates. */
  insecure?: boolean;
  headers?: Record<string, string>;
  openTimeoutMs?: number;
  onMessage: (message: Record<string, unknown>) => void;
  onClose?: (reason: string) => void;
}

export class JsonChannel {
  private socket?: WebSocket;
  private opening?: Promise<void>;

  constructor(private readonly options: ChannelOptions) {}

  get isOpen(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  open(): Promise<void> {
    if (this.isOpen) return Promise.resolve();
    if (this.opening) return this.opening;

    this.opening = new Promise<void>((resolve, reject) => {
      let settled = false;
      const socket = new WebSocket(this.options.url, {
        headers: this.options.headers,
        ...(this.options.insecure === false ? {} : { tls: { rejectUnauthorized: false } }),
      } as unknown as string[]);

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        socket.close();
        reject(
          new DeviceError(
            `${this.options.label ?? "The device"} accepted the connection but never answered. Look for a prompt on screen.`,
            "pairing",
          ),
        );
      }, this.options.openTimeoutMs ?? 8000);

      socket.addEventListener("open", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.socket = socket;
        resolve();
      });

      socket.addEventListener("message", (event) => {
        try {
          this.options.onMessage(JSON.parse(String(event.data)) as Record<string, unknown>);
        } catch {
          /* not every frame is JSON */
        }
      });

      socket.addEventListener("error", () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new DeviceError(`${this.options.label ?? "The device"} refused the remote channel.`, "unreachable"));
          return;
        }
        this.options.onClose?.("error");
      });

      socket.addEventListener("close", () => {
        this.socket = undefined;
        this.opening = undefined;
        clearTimeout(timer);
        if (settled) this.options.onClose?.("closed");
      });
    });

    return this.opening;
  }

  send(message: unknown): boolean {
    if (!this.isOpen) return false;
    this.socket!.send(typeof message === "string" ? message : JSON.stringify(message));
    return true;
  }

  close(): void {
    try {
      this.socket?.close();
    } catch {
      /* already gone */
    }
    this.socket = undefined;
    this.opening = undefined;
  }
}

export function encodeBase64(value: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(value)));
}
