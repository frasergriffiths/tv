import { postJson, readJson, request } from "../net/http.ts";
import { xmlFields } from "../net/xml.ts";
import type { DeviceKind } from "../types.ts";

export interface ProbeResult {
  kind: DeviceKind;
  name?: string;
  model?: string;
}

async function isRoku(host: string): Promise<ProbeResult | null> {
  try {
    const { body } = await request(`http://${host}:8060/query/device-info`, { timeoutMs: 900 });
    if (!body.includes("device-info")) return null;
    const fields = xmlFields(body);
    return {
      kind: "roku",
      name: fields["user-device-name"] ?? fields["friendly-device-name"],
      model: fields["model-name"],
    };
  } catch {
    return null;
  }
}

async function isSamsung(host: string): Promise<ProbeResult | null> {
  try {
    const info = await readJson<{ device?: { name?: string; modelName?: string } }>(`http://${host}:8001/api/v2/`, {
      timeoutMs: 900,
    });
    if (!info.device) return null;
    return { kind: "samsung", name: info.device.name, model: info.device.modelName };
  } catch {
    return null;
  }
}

async function isSony(host: string): Promise<ProbeResult | null> {
  try {
    const { body } = await postJson(
      `http://${host}/sony/system`,
      { method: "getSystemInformation", params: [], id: 1, version: "1.0" },
      { timeoutMs: 900 },
    );
    const parsed = JSON.parse(body) as { result?: [{ name?: string; model?: string }] };
    if (!parsed.result) return null;
    return { kind: "sony", name: parsed.result[0]?.name, model: parsed.result[0]?.model };
  } catch {
    return null;
  }
}

async function isPhilips(host: string): Promise<ProbeResult | null> {
  for (const version of [6, 5, 4]) {
    try {
      const info = await readJson<{ name?: string; model?: string }>(`http://${host}:1925/${version}/system`, {
        timeoutMs: 900,
      });
      if (info.name) return { kind: "philips", name: info.name, model: info.model };
    } catch {
      /* try the next JointSpace version */
    }
  }
  return null;
}

async function speaks(host: string, port: number, expect?: string, timeoutMs = 900): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const settle = (value: boolean) => {
      if (done) return;
      done = true;
      resolve(value);
    };
    const timer = setTimeout(() => settle(false), timeoutMs);
    Bun.connect({
      hostname: host,
      port,
      socket: {
        data(_socket, data) {
          clearTimeout(timer);
          const text = new TextDecoder().decode(data);
          settle(expect ? text.startsWith(expect) : true);
          void _socket.end();
        },
        error() {
          clearTimeout(timer);
          settle(false);
        },
        connectError() {
          clearTimeout(timer);
          settle(false);
        },
        open(socket) {
          if (!expect) {
            clearTimeout(timer);
            settle(true);
            socket.end();
          }
        },
      },
    }).catch(() => {
      clearTimeout(timer);
      settle(false);
    });
  });
}

async function isSky(host: string): Promise<ProbeResult | null> {
  const found = await speaks(host, 49160, "SKY");
  return found ? { kind: "sky" } : null;
}

async function isLg(host: string): Promise<ProbeResult | null> {
  const found = (await speaks(host, 3000)) || (await speaks(host, 3001));
  return found ? { kind: "lg" } : null;
}

async function isCast(host: string): Promise<ProbeResult | null> {
  const found = await speaks(host, 8009);
  return found ? { kind: "chromecast" } : null;
}

/** Asks one port on a host what it is, for screens set up on a port of their own. */
export async function probePort(host: string, port: number): Promise<ProbeResult | null> {
  const base = `http://${host}:${port}`;

  try {
    const { body } = await request(`${base}/query/device-info`, { timeoutMs: 900 });
    if (body.includes("device-info")) {
      const fields = xmlFields(body);
      return {
        kind: "roku",
        name: fields["user-device-name"] ?? fields["friendly-device-name"],
        model: fields["model-name"],
      };
    }
  } catch {
    /* not a Roku */
  }

  try {
    const info = await readJson<{ device?: { name?: string; modelName?: string } }>(`${base}/api/v2/`, {
      timeoutMs: 800,
    });
    if (info.device) return { kind: "samsung", name: info.device.name, model: info.device.modelName };
  } catch {
    /* not a Samsung */
  }

  try {
    const { body } = await postJson(
      `${base}/sony/system`,
      { method: "getSystemInformation", params: [], id: 1, version: "1.0" },
      { timeoutMs: 800 },
    );
    const parsed = JSON.parse(body) as { result?: [{ name?: string; model?: string }] };
    if (parsed.result) return { kind: "sony", name: parsed.result[0]?.name, model: parsed.result[0]?.model };
  } catch {
    /* not a Sony */
  }

  try {
    const info = await readJson<{ name?: string; model?: string }>(`${base}/system`, { timeoutMs: 800 });
    if (info.name) return { kind: "philips", name: info.name, model: info.model };
  } catch {
    /* not a Philips */
  }

  if (await speaks(host, port, "SKY")) return { kind: "sky" };
  return null;
}

/** Asks a known address what it is, for screens that never advertise themselves. */
export async function probeHost(host: string): Promise<ProbeResult | null> {
  const answers = await Promise.all([isRoku(host), isSamsung(host), isSony(host), isPhilips(host)]);
  const named = answers.find((answer) => answer !== null);
  if (named) return named;

  const transports = await Promise.all([isSky(host), isLg(host), isCast(host)]);
  return transports.find((answer) => answer !== null) ?? null;
}
