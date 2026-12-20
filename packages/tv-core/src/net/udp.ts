export interface Reply {
  data: Uint8Array;
  address: string;
  port: number;
}

export interface UdpSocket {
  port: number;
  send(data: Uint8Array | string, port: number, address: string): number | boolean;
  setBroadcast(flag: boolean): void;
  setMulticastTTL(ttl: number): void;
  setMulticastLoopback(flag: boolean): void;
  addMembership(group: string): void;
  close(): void;
}

export type Send = (data: Uint8Array | string, port: number, address: string) => void;

export interface ExchangeOptions {
  /** How long to keep listening after the first probe. */
  timeoutMs: number;
  /** Re-send the probe on this cadence while listening. Zero sends once. */
  repeatMs?: number;
  bind?: { hostname?: string; port?: number };
  /** Joins a multicast group, sets a TTL, or otherwise tunes the socket. */
  prepare?: (socket: UdpSocket) => void;
  send: (send: Send) => void;
  onReply: (reply: Reply) => void;
}

/**
 * Opens a UDP socket, sends probes, and collects replies for a fixed window.
 *
 * Both SSDP and mDNS ask for unicast replies, so the app never has to join a
 * multicast group to hear back from a device.
 */
export async function exchange(options: ExchangeOptions): Promise<void> {
  const socket = (await Bun.udpSocket({
    hostname: options.bind?.hostname ?? "0.0.0.0",
    port: options.bind?.port ?? 0,
    socket: {
      data: (_socket, data, port, address) => {
        options.onReply({ data: new Uint8Array(data), address, port });
      },
    },
  })) as unknown as UdpSocket;

  const deadline = Date.now() + options.timeoutMs;
  const repeatMs = options.repeatMs ?? 0;
  let nextRepeat = Date.now() + repeatMs;

  try {
    options.prepare?.(socket);
    const send: Send = (data, port, address) => {
      try {
        socket.send(typeof data === "string" ? new TextEncoder().encode(data) : data, port, address);
      } catch {
        /* a socket closed mid-flight is not worth failing the whole scan */
      }
    };

    options.send(send);

    while (Date.now() < deadline) {
      await Bun.sleep(Math.min(150, Math.max(1, deadline - Date.now())));
      if (repeatMs > 0 && Date.now() >= nextRepeat) {
        options.send(send);
        nextRepeat = Date.now() + repeatMs;
      }
    }
  } finally {
    socket.close();
  }
}

export function decode(data: Uint8Array): string {
  return new TextDecoder().decode(data);
}
