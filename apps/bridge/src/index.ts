import { DeviceRegistry } from "@tv/core";
import { openCredentials } from "./credentials.ts";
import { createRouter } from "./routes.ts";

const PORT = Number(Bun.env.TV_PORT ?? 8787);
const HOST = Bun.env.TV_HOST ?? "127.0.0.1";

const credentials = await openCredentials();

let server: ReturnType<typeof Bun.serve> | undefined;

const registry = new DeviceRegistry({
  store: credentials,
  scanIntervalMs: 20_000,
  discover: Bun.env.TV_DISCOVERY !== "off",
  onChange: (devices) =>
    server?.publish("devices", JSON.stringify({ type: "devices", devices, scanned: registry.hasScanned })),
  onLog: (line) => console.log(line),
});

const route = createRouter(registry);

server = Bun.serve({
  port: PORT,
  hostname: HOST,
  idleTimeout: 60,
  fetch(request, self) {
    if (new URL(request.url).pathname === "/ws") {
      if (self.upgrade(request, { data: undefined })) return undefined;
      return new Response("Expected a WebSocket upgrade", { status: 400 });
    }
    return route(request);
  },
  websocket: {
    open(socket) {
      socket.subscribe("devices");
      socket.send(JSON.stringify({ type: "devices", devices: registry.list(), scanned: registry.hasScanned }));
    },
    message() {
      /* the app talks over HTTP and only listens here */
    },
  },
});

console.log(`tv bridge on http://${HOST}:${PORT}`);
registry.start();

const shutdown = () => {
  registry.stop();
  server?.stop(true);
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
