import { exchange } from "../net/udp.ts";
import { decode } from "../net/udp.ts";

export interface SsdpResult {
  /** IPv4 address of the responder. */
  host: string;
  location?: string;
  server?: string;
  usn?: string;
  st?: string;
  headers: Record<string, string>;
}

const SSDP_ADDRESS = "239.255.255.250";
const SSDP_PORT = 1900;

const SEARCH_TARGETS = [
  "urn:dial-multiscreen-org:service:dial:1",
  "roku:ecp",
  "urn:schemas-sony-com:service:ScalarWebAPI:1",
  "urn:samsung.com:device:RemoteControlReceiver:1",
  "urn:lge-com:service:webos-second-screen:1",
  "urn:schemas-philips-tv:device:tv:1",
  "urn:schemas-udap:service:mac2:1",
  "urn:schemas-kinoma-com:device:TV:1",
  "ssdp:all",
];

function parseHeaders(raw: string): { headers: Record<string, string>; status: string } {
  const lines = raw.split(/\r?\n/);
  const status = lines.shift() ?? "";
  const headers: Record<string, string> = {};
  for (const line of lines) {
    const index = line.indexOf(":");
    if (index === -1) continue;
    const name = line.slice(0, index).trim().toLowerCase();
    const value = line.slice(index + 1).trim();
    if (name) headers[name] = value;
  }
  return { headers, status };
}

function probeMessage(searchTarget: string): string {
  return [
    "M-SEARCH * HTTP/1.1",
    `HOST: ${SSDP_ADDRESS}:${SSDP_PORT}`,
    'MAN: "ssdp:discover"',
    "MX: 1",
    `ST: ${searchTarget}`,
    "",
    "",
  ].join("\r\n");
}

/** Sends M-SEARCH probes and collects the unicast replies. */
export async function searchSsdp(timeoutMs = 2600): Promise<SsdpResult[]> {
  const found = new Map<string, SsdpResult>();

  await exchange({
    timeoutMs,
    repeatMs: 700,
    prepare: (socket) => {
      socket.setMulticastTTL(4);
      socket.setMulticastLoopback(false);
    },
    send: (send) => {
      for (const target of SEARCH_TARGETS) send(probeMessage(target), SSDP_PORT, SSDP_ADDRESS);
    },
    onReply: ({ data, address }) => {
      const { headers, status } = parseHeaders(decode(data));
      if (!status.toUpperCase().startsWith("HTTP/1.1 200")) return;
      const key = `${address}|${headers.usn ?? headers.st ?? ""}|${headers.location ?? ""}`;
      found.set(key, {
        host: address,
        location: headers.location,
        server: headers.server,
        usn: headers.usn,
        st: headers.st,
        headers,
      });
    },
  });

  return [...found.values()];
}
