export interface LanAddress {
  address: string;
}

const PROBES = [
  { hostname: "1.1.1.1", port: 53 },
  { hostname: "8.8.8.8", port: 53 },
  { hostname: "192.168.0.1", port: 80 },
];

/**
 * Finds the address other devices on the network see this machine on.
 *
 * Connecting a socket and reading its local address is the one way to get this
 * without asking the operating system for its interface table.
 */
export async function lanAddress(): Promise<string | undefined> {
  for (const probe of PROBES) {
    try {
      const socket = await Bun.connect({ ...probe, socket: {} });
      const address = socket.localAddress;
      socket.end();
      if (address && !address.startsWith("127.")) return address;
    } catch {
      /* try the next probe */
    }
  }
  return undefined;
}

export async function lanAddresses(): Promise<LanAddress[]> {
  const address = await lanAddress();
  return address ? [{ address }] : [];
}
