/** Wake-on-LAN, so a set in standby can be switched on from the app. */
export async function wakeOnLan(mac: string, host?: string): Promise<void> {
  const clean = mac.replace(/[^0-9a-fA-F]/g, "");
  if (clean.length !== 12) throw new Error(`Not a MAC address: ${mac}`);

  const packet = new Uint8Array(102).fill(0xff);
  const address = clean.match(/.{2}/g)!.map((pair) => Number.parseInt(pair, 16));
  for (let repeat = 0; repeat < 16; repeat += 1) {
    packet.set(address, 6 + repeat * 6);
  }

  const socket = await Bun.udpSocket({ hostname: "0.0.0.0", port: 0 });
  socket.setBroadcast(true);
  try {
    socket.send(packet, 9, "255.255.255.255");
    if (host) socket.send(packet, 9, host);
  } finally {
    socket.close();
  }
}

export function normaliseMac(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const clean = value.replace(/[^0-9a-fA-F]/g, "").toUpperCase();
  if (clean.length !== 12) return undefined;
  return clean.match(/.{2}/g)!.join(":");
}
