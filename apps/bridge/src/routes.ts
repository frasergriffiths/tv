import { DeviceError, lanAddresses } from "@tv/core";
import type { DeviceRegistry, Key } from "@tv/core";

const WEB_ROOT = `${import.meta.dir}/../../web/dist`;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
};

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function failure(error: unknown): Response {
  if (error instanceof DeviceError) {
    const status = error.code === "unreachable" ? 504 : error.code === "unsupported" ? 422 : 409;
    return json({ error: error.message, code: error.code }, status);
  }
  return json({ error: error instanceof Error ? error.message : String(error), code: "failed" }, 500);
}

async function serveStatic(pathname: string): Promise<Response | null> {
  const relative = pathname === "/" ? "/index.html" : pathname;
  const file = Bun.file(`${WEB_ROOT}${relative}`);
  if (await file.exists()) {
    const type = MIME[relative.slice(relative.lastIndexOf("."))] ?? "application/octet-stream";
    return new Response(file, { headers: { "Content-Type": type } });
  }
  const index = Bun.file(`${WEB_ROOT}/index.html`);
  if (await index.exists()) return new Response(index, { headers: { "Content-Type": MIME[".html"]! } });
  return null;
}

export function createRouter(registry: DeviceRegistry) {
  return async function route(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    try {
      if (path === "/api/health") return json({ ok: true, uptime: Math.round(performance.now() / 1000) });

      if (path === "/api/network") {
        return json({
          addresses: await lanAddresses(),
          bridge: { host: url.hostname, port: Number(url.port) },
        });
      }

      if (path === "/api/devices" && method === "GET")
        return json({ devices: registry.list(), scanned: registry.hasScanned });

      if (path === "/api/devices/scan" && method === "POST")
        return json({ devices: await registry.scan(), scanned: true });

      if (path === "/api/devices/add" && method === "POST") {
        const body = (await request.json().catch(() => ({}))) as { host?: string };
        if (!body.host) return json({ error: "Give the address of the screen." }, 400);
        return json({ device: await registry.addHost(body.host) });
      }

      const icon = /^\/api\/devices\/([^/]+)\/icons\/(.+)$/.exec(path);
      if (icon) {
        const drawn = await registry.appIcon(decodeURIComponent(icon[1]!), decodeURIComponent(icon[2]!));
        if (!drawn) return new Response(null, { status: 404 });
        return new Response(new Blob([drawn.data as BlobPart]), {
          headers: { "Content-Type": drawn.type, "Cache-Control": "public, max-age=86400" },
        });
      }

      const match = /^\/api\/devices\/([^/]+)\/([a-z]+)$/.exec(path);
      if (!match) {
        if (path.startsWith("/api/")) return json({ error: `No route for ${method} ${path}` }, 404);
        const asset = await serveStatic(path);
        return asset ?? json({ error: "The web build is missing. Run bun run build, or use bun run dev." }, 404);
      }

      const id = decodeURIComponent(match[1]!);
      const action = match[2]!;
      const body =
        method === "POST" ? ((await request.json().catch(() => ({}))) as Record<string, unknown>) : {};

      switch (action) {
        case "rename":
          return json({ device: registry.rename(id, String(body.name ?? "")) });
        case "refresh":
          return json({ device: await registry.refreshDevice(id) });
        case "key":
          await registry.sendKey(id, body.key as Key);
          return json({ ok: true });
        case "text":
          await registry.sendText(id, String(body.text ?? ""));
          return json({ ok: true });
        case "volume":
          await registry.setVolume(id, Number(body.level ?? 0));
          return json({ ok: true });
        case "mute":
          await registry.setMuted(id, Boolean(body.muted));
          return json({ ok: true });
        case "power":
          await registry.setPower(id, Boolean(body.on));
          return json({ ok: true });
        case "apps":
          return json({ apps: await registry.apps(id) });
        case "launch":
          await registry.launch(id, String(body.appId ?? ""));
          return json({ ok: true });
        default:
          return json({ error: `No such action: ${action}` }, 404);
      }
    } catch (error) {
      return failure(error);
    }
  };
}
