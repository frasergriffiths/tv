import { request } from "../net/http.ts";
import { xmlFields } from "../net/xml.ts";

export interface Description {
  friendlyName?: string;
  modelName?: string;
  manufacturer?: string;
}

const cache = new Map<string, { at: number; value: Description }>();
const TTL_MS = 5 * 60 * 1000;

/** Reads the UPnP description a DLNA or DIAL endpoint advertises, for the real name. */
export async function readDescription(location: string | undefined): Promise<Description> {
  if (!location) return {};
  const cached = cache.get(location);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;

  try {
    const { body, status } = await request(location, { timeoutMs: 2200, label: "The screen description" });
    if (status >= 400) return {};
    const value: Description = {
      friendlyName: xmlFields(body)["friendlyName"],
      modelName: xmlFields(body)["modelName"],
      manufacturer: xmlFields(body)["manufacturer"],
    };
    cache.set(location, { at: Date.now(), value });
    return value;
  } catch {
    return {};
  }
}
