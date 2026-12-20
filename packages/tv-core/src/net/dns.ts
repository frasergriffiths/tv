/** Minimal DNS wire format support: enough for mDNS service discovery. */

export const TYPE = { A: 1, PTR: 12, TXT: 16, AAAA: 28, SRV: 33 } as const;

export type DnsRecord =
  | { name: string; type: "PTR"; ttl: number; target: string }
  | { name: string; type: "SRV"; ttl: number; priority: number; weight: number; port: number; target: string }
  | { name: string; type: "TXT"; ttl: number; entries: Record<string, string> }
  | { name: string; type: "A"; ttl: number; address: string }
  | { name: string; type: "AAAA"; ttl: number; address: string }
  | { name: string; type: "OTHER"; ttl: number };

export function encodeName(name: string): number[] {
  const out: number[] = [];
  for (const label of name.split(".").filter((part) => part.length > 0)) {
    const bytes = [...new TextEncoder().encode(label)];
    out.push(bytes.length, ...bytes);
  }
  out.push(0);
  return out;
}

/** Builds a query. `unicast` sets the QU bit so replies come straight back to us. */
export function encodeQuestion(name: string, type: number, unicast = true): Uint8Array {
  const header = [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0];
  const cls = unicast ? [0x80, 0x01] : [0x00, 0x01];
  return new Uint8Array([...header, ...encodeName(name), 0, type, ...cls]);
}

function readName(view: DataView, bytes: Uint8Array, start: number): { name: string; offset: number } {
  const labels: string[] = [];
  let offset = start;
  let jumped = false;
  let guard = 0;

  while (offset < bytes.length && guard < 64) {
    guard += 1;
    const length = bytes[offset]!;
    if (length === 0) {
      offset += 1;
      if (!jumped) return { name: labels.join("."), offset };
      return { name: labels.join("."), offset: start + 2 };
    }
    if ((length & 0xc0) === 0xc0) {
      const pointer = ((length & 0x3f) << 8) | bytes[offset + 1]!;
      if (!jumped) jumped = true;
      offset = pointer;
      continue;
    }
    const label = new TextDecoder().decode(bytes.subarray(offset + 1, offset + 1 + length));
    labels.push(label);
    offset += 1 + length;
  }
  void view;
  return { name: labels.join("."), offset };
}

export function decodePacket(bytes: Uint8Array): DnsRecord[] {
  if (bytes.length < 12) return [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const questions = view.getUint16(4);
  const answerCount = view.getUint16(6) + view.getUint16(8) + view.getUint16(10);

  let offset = 12;
  for (let index = 0; index < questions; index += 1) {
    const read = readName(view, bytes, offset);
    offset = read.offset + 4;
  }

  const records: DnsRecord[] = [];
  for (let index = 0; index < answerCount && offset < bytes.length; index += 1) {
    const read = readName(view, bytes, offset);
    offset = read.offset;
    if (offset + 10 > bytes.length) break;
    const type = view.getUint16(offset);
    const ttl = view.getUint32(offset + 4);
    const length = view.getUint16(offset + 8);
    offset += 10;
    const body = bytes.subarray(offset, offset + length);
    offset += length;

    if (type === TYPE.PTR) {
      records.push({ name: read.name, type: "PTR", ttl, target: readName(view, bytes, offset - length).name });
    } else if (type === TYPE.SRV && body.length >= 6) {
      const target = readName(view, bytes, offset - length + 6).name;
      records.push({
        name: read.name,
        type: "SRV",
        ttl,
        priority: new DataView(body.buffer, body.byteOffset).getUint16(0),
        weight: new DataView(body.buffer, body.byteOffset).getUint16(2),
        port: new DataView(body.buffer, body.byteOffset).getUint16(4),
        target,
      });
    } else if (type === TYPE.TXT) {
      const entries: Record<string, string> = {};
      let cursor = 0;
      const decoder = new TextDecoder();
      while (cursor < body.length) {
        const size = body[cursor]!;
        const text = decoder.decode(body.subarray(cursor + 1, cursor + 1 + size));
        cursor += 1 + size;
        const split = text.indexOf("=");
        if (split > 0) entries[text.slice(0, split)] = text.slice(split + 1);
      }
      records.push({ name: read.name, type: "TXT", ttl, entries });
    } else if (type === TYPE.A && body.length === 4) {
      records.push({ name: read.name, type: "A", ttl, address: [...body].join(".") });
    } else if (type === TYPE.AAAA && body.length === 16) {
      const parts: string[] = [];
      for (let part = 0; part < 16; part += 2) {
        parts.push(((body[part]! << 8) | body[part + 1]!).toString(16));
      }
      records.push({ name: read.name, type: "AAAA", ttl, address: parts.join(":") });
    } else {
      records.push({ name: read.name, type: "OTHER", ttl });
    }
  }

  return records;
}
