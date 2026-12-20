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
  apps: [string, string][];
}

const SCREENS: Screen[] = [
  {
    port: 8060,
    name: "Living Room",
    model: "TCL Roku TV",
    apps: [
      ["12", "Netflix"],
      ["13", "Prime Video"],
      ["199646", "YouTube"],
      ["2285", "Disney+"],
      ["551012", "Apple TV"],
      ["8378", "BBC iPlayer"],
      ["41468", "Spotify"],
      ["69307", "Plex"],
    ],
  },
  {
    port: 8061,
    name: "Kitchen",
    model: "Roku Streaming Stick",
    apps: [
      ["12", "Netflix"],
      ["199646", "YouTube"],
      ["8378", "BBC iPlayer"],
      ["198805", "ITVX"],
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

function icon(appId: string): Response {
  const name = SCREENS.flatMap((screen) => screen.apps).find(([id]) => id === appId)?.[1] ?? "?";
  const letter = name.slice(0, 1).toUpperCase();
  const hue = [...appId].reduce((total, character) => total + character.charCodeAt(0), 0) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect width="64" height="64" rx="14" fill="hsl(${hue} 45% 26%)"/>
<text x="32" y="43" font-family="Helvetica, Arial, sans-serif" font-size="32" font-weight="600"
 fill="#ffffff" text-anchor="middle">${letter}</text></svg>`;
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml" } });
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
