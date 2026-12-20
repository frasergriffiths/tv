/**
 * Fake screens, for working on the app without a TV on the desk.
 *
 *   bun run mock
 *
 * Then use "Add a screen by address" with 127.0.0.2. The bridge will not find
 * these by itself: they do not answer SSDP or multicast DNS.
 */

interface Screen {
  port: number;
  name: string;
  model: string;
  apps: [id: string, name: string, logo: string][];
}

const SCREENS: Screen[] = [
  {
    port: 8060,
    name: "Living Room",
    model: "TCL Roku TV",
    apps: [
      ["12", "Netflix", "netflix"],
      ["199646", "YouTube", "youtube"],
      ["2285", "Disney+", "disneyplus"],
      ["551012", "Apple TV", "appletv"],
      ["41468", "Spotify", "spotify"],
      ["69307", "Plex", "plex"],
      ["198805", "ITVX", "itvx"],
    ],
  },
  {
    port: 8061,
    name: "Kitchen",
    model: "Roku Streaming Stick",
    apps: [
      ["12", "Netflix", "netflix"],
      ["199646", "YouTube", "youtube"],
      ["198805", "ITVX", "itvx"],
      ["41468", "Spotify", "spotify"],
    ],
  },
];

function deviceInfo(screen: Screen): string {
  return `<?xml version="1.0" encoding="UTF-8" ?><device-info>
<udn>mock-${screen.port}</udn>
<serial-number>mock-${screen.port}</serial-number>
<model-name>${screen.model}</model-name>
<friendly-device-name>${screen.name}</friendly-device-name>
<user-device-name>${screen.name}</user-device-name>
<power-mode>PowerOn</power-mode>
</device-info>`;
}

function appList(screen: Screen): string {
  const apps = screen.apps
    .map(([id, name]) => `<app id="${id}" type="appl" version="1.0.0">${name}</app>`)
    .join("");
  return `<?xml version="1.0"?><apps>${apps}</apps>`;
}

/**
 * Real brand marks, from Simple Icons and Wikimedia Commons, so the mock looks
 * like a screen with apps rather than a wall of letters.
 */
async function icon(appId: string): Promise<Response> {
  const logo = SCREENS.flatMap((screen) => screen.apps).find(([id]) => id === appId)?.[2];
  const file = logo ? Bun.file(`${import.meta.dir}/logos/${logo}.svg`) : undefined;
  if (!file || !(await file.exists())) return new Response("no icon", { status: 404 });
  return new Response(file, { headers: { "Content-Type": "image/svg+xml" } });
}

for (const screen of SCREENS) {
  Bun.serve({
    port: screen.port,
    hostname: "127.0.0.1",
    fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/query/device-info") return new Response(deviceInfo(screen), { headers: { "Content-Type": "text/xml" } });
      if (path === "/query/apps") return new Response(appList(screen), { headers: { "Content-Type": "text/xml" } });
      if (path.startsWith("/query/icon/")) return icon(path.split("/")[3] ?? "");
      if (path.startsWith("/keypress/") || path.startsWith("/launch/")) {
        console.log(`${screen.name}: ${path.split("/")[1]} ${decodeURIComponent(path.split("/")[2] ?? "")}`);
        return new Response("OK");
      }
      return new Response("not found", { status: 404 });
    },
  });
}

console.log(
  `Mock screens ready. Add ${SCREENS.map((screen) => `127.0.0.1:${screen.port}`).join(" and ")} by address.`,
);
