import { exchange } from "../net/udp.ts";
import { TYPE, decodePacket, encodeQuestion } from "../net/dns.ts";
import type { DnsRecord } from "../net/dns.ts";

export interface MdnsService {
  service: string;
  name: string;
  host?: string;
  port: number;
  addresses: string[];
  txt: Record<string, string>;
}

const MDNS_ADDRESS = "224.0.0.251";
const MDNS_PORT = 5353;

const SERVICES = [
  "_googlecast._tcp.local",
  "_androidtvremote2._tcp.local",
  "_airplay._tcp.local",
  "_samsungmsf._tcp.local",
  "_viziocast._tcp.local",
  "_librescreen._tcp.local",
];

function isRecord(record: DnsRecord): boolean {
  return record.type !== "OTHER";
}

/** Queries the multicast DNS names that screens publish, and assembles the answers. */
export async function searchMdns(timeoutMs = 2600): Promise<MdnsService[]> {
  const services = new Map<string, string>();
  const hosts = new Map<string, { port: number; target: string }>();
  const txt = new Map<string, Record<string, string>>();
  const addresses = new Map<string, string[]>();

  await exchange({
    timeoutMs,
    repeatMs: 900,
    prepare: (socket) => {
      socket.setMulticastTTL(4);
      socket.setMulticastLoopback(false);
      try {
        socket.addMembership(MDNS_ADDRESS);
      } catch {
        /* a unicast reply still arrives without joining the group */
      }
    },
    send: (send) => {
      for (const service of SERVICES) {
        send(encodeQuestion(service, TYPE.PTR), MDNS_PORT, MDNS_ADDRESS);
      }
    },
    onReply: ({ data, address }) => {
      for (const record of decodePacket(data)) {
        if (!isRecord(record)) continue;
        if (record.type === "PTR") {
          services.set(record.target, record.name);
        } else if (record.type === "SRV") {
          hosts.set(record.name, { port: record.port, target: record.target });
        } else if (record.type === "TXT") {
          txt.set(record.name, record.entries);
        } else if (record.type === "A") {
          const known = addresses.get(record.name) ?? [];
          if (!known.includes(record.address)) known.push(record.address);
          addresses.set(record.name, known);
        }
      }
      if (addresses.size === 0 && address.includes(".")) {
        const key = `${address}.local`;
        addresses.set(key, [address]);
      }
    },
  });

  const results: MdnsService[] = [];
  for (const [instance, service] of services) {
    const host = hosts.get(instance);
    const found = host ? (addresses.get(host.target) ?? []) : [];
    results.push({
      service: service.replace(/^_/, "").replace(/\._tcp\.local$/, ""),
      name: instance.replace(`.${service}.local`, ""),
      host: host?.target,
      port: host?.port ?? 0,
      addresses: found,
      txt: txt.get(instance) ?? {},
    });
  }

  return results;
}
