import { DeviceError } from "../types.ts";

export interface HttpResponse {
  status: number;
  headers: Headers;
  body: string;
}

export interface RequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  label?: string;
}

export async function request(url: string, options: RequestOptions = {}): Promise<HttpResponse> {
  const { timeoutMs = 4000, label, ...init } = options;
  let response: Response;
  try {
    response = await fetch(url, {
      method: init.method ?? "GET",
      headers: init.headers,
      body: init.body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new DeviceError(`${label ?? "The device"} did not answer (${reason}).`, "unreachable");
  }

  if (response.status === 401 || response.status === 403) {
    throw new DeviceError(`${label ?? "The device"} refused the request. It may need pairing or a PIN.`, "unauthorised");
  }

  return {
    status: response.status,
    headers: response.headers,
    body: await response.text().catch(() => ""),
  };
}

export function postJson(url: string, payload: unknown, options: RequestOptions = {}): Promise<HttpResponse> {
  return request(url, {
    ...options,
    method: options.method ?? "POST",
    headers: { "Content-Type": "application/json", ...options.headers },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
}

export async function readJson<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const response = await request(url, options);
  return JSON.parse(response.body) as T;
}
