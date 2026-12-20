import { postJson, readJson, request } from "../net/http.ts";
import { xmlFields } from "../net/xml.ts";
import type { DeviceKind } from "../types.ts";

export interface DeviceFacts {
  name?: string;
  model?: string;
}

async function rokuFacts(host: string): Promise<DeviceFacts> {
  try {
    const { body } = await request(`http://${host}:8060/query/device-info`, { timeoutMs: 2000 });
    const fields = xmlFields(body);
    return { name: fields["user-device-name"] ?? fields["friendly-device-name"], model: fields["model-name"] };
  } catch {
    return {};
  }
}

async function samsungFacts(host: string): Promise<DeviceFacts> {
  try {
    const info = await readJson<{ device?: { name?: string; modelName?: string } }>(`http://${host}:8001/api/v2/`, {
      timeoutMs: 2000,
    });
    return { name: info.device?.name, model: info.device?.modelName };
  } catch {
    return {};
  }
}

async function sonyFacts(host: string): Promise<DeviceFacts> {
  try {
    const { body } = await postJson(
      `http://${host}/sony/system`,
      { method: "getSystemInformation", params: [], id: 1, version: "1.0" },
      { timeoutMs: 2000 },
    );
    const parsed = JSON.parse(body) as { result?: [{ name?: string; model?: string }] };
    return { name: parsed.result?.[0]?.name, model: parsed.result?.[0]?.model };
  } catch {
    return {};
  }
}

async function philipsFacts(host: string): Promise<DeviceFacts> {
  try {
    const info = await readJson<{ name?: string; model?: string }>(`http://${host}:1925/6/system`, { timeoutMs: 2000 });
    return { name: info.name, model: info.model };
  } catch {
    return {};
  }
}

export function readFacts(kind: DeviceKind, host: string): Promise<DeviceFacts> {
  switch (kind) {
    case "roku":
      return rokuFacts(host);
    case "samsung":
      return samsungFacts(host);
    case "sony":
      return sonyFacts(host);
    case "philips":
      return philipsFacts(host);
    default:
      return Promise.resolve({});
  }
}
