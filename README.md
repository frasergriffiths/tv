# tv

Find the screens on your local network and use their remote from a browser.

![The screens on the network](docs/screens.png)

No app store, no account, no cloud. The page and a small Bun server run on your
own machine, and the server talks to the screens directly over your network.

## Why there is a server

A web page cannot find or drive a TV on its own. Browsers have no UDP and no
multicast, which is how every TV announces itself, and the remote control
endpoints built into TVs send no CORS headers, so a page cannot call them even
when it knows the address.

So the project is two pieces. `apps/bridge` is a Bun server that does the
discovery and the talking. `apps/web` is the React page, which asks the bridge
for the list of screens and tells it which key to press. Nothing leaves your
machine, and the bridge listens on `127.0.0.1` unless you tell it otherwise.

```
browser ──▶ bridge ──▶ screen
       HTTP      SSDP, TCP, mDNS
```

## The remote

![The remote](docs/remote.png)

A direction pad, transport, volume and channel, and an optional number pad, on
one grid. Screens that report their level get a volume slider alongside the
volume keys, and the number pad stays hidden until you ask for it. Screens that
publish their apps get an app picker beside the remote, with each app's own logo
served from the screen. Screens that accept typed text get a
quiet line that opens a field when you need it. Buttons are drawn from what the
screen itself reports, so nothing appears that the screen cannot answer.

The arrow keys, Enter and Backspace drive the pad when the page has focus.

## Screens it can drive

| Screen | How it is found | Keys | Text | Apps | Notes |
| --- | --- | --- | --- | --- | --- |
| Sky Q, Sky+ HD | SSDP (`BSKYB`) | Yes | No | No | Full network key set on port 49160. Volume and mute stay with the TV remote |
| Roku, Roku TV | SSDP (`roku:ecp`) | Yes | Yes | Yes | External control on port 8060 |
| Samsung Tizen | SSDP, mDNS | Yes | Yes | No | The screen asks you to allow the remote once, then remembers you |
| LG webOS | SSDP, mDNS | Yes | Yes | Yes | The screen asks once, then remembers you |
| Sony Bravia | SSDP, mDNS | Yes | No | Yes | Key codes are read from the set at runtime |
| Philips | SSDP | Yes | Yes | No | JointSpace on port 1925 |
| Cast built in, Chromecast, Google TV | mDNS | Volume, playback | No | No | Cast cannot switch a screen on or off |
| Anything else | Both | No | No | No | Listed so you can see it is there |

A screen that never announces itself can be added by address from the Discovery
area, with an optional port: `192.168.0.42` or `192.168.0.42:8060`. That covers
Sky Glass, and screens on a network that blocks multicast.

Names are yours. Rename a screen on its own page and the name is kept in `~/.tv`.

### Why Sky cannot open its apps from here

Sky's box will list its apps, at `:9006/as/apps`, but it will not let anything
on the network open one. Its local API answers every launch route with
`Invalid URL`, and its DIAL endpoint accepts any request and does nothing. The
remote works, and the app picker stays hidden rather than offering buttons that
would not work.

## Run it

You need [Bun](https://bun.com). Nothing else.

```
bun install
bun run dev
```

Open <http://127.0.0.1:5180>. The bridge runs on port 8787 and the dev server
proxies to it.

To build and serve everything from one process:

```
bun run build
bun run start
```

That serves <http://127.0.0.1:8787>.

### From a phone

The remote is built for a phone first. To use it from another device on the
network, let the bridge listen beyond loopback:

```
TV_HOST=0.0.0.0 bun run start
```

Then open `http://<this-machine>:8787` on the phone. Anyone on that network can
now press those buttons, so only do this on a network you trust.

| Variable | Default | What it does |
| --- | --- | --- |
| `TV_PORT` | `8787` | Port the bridge listens on |
| `TV_HOST` | `127.0.0.1` | Address the bridge binds to |
| `TV_DISCOVERY` | on | Set `off` to drive the list only by address |

## Working on it

```
bun run mock
```

Starts two fake screens on `127.0.0.1:8060` and `127.0.0.1:8061`, so you can
work without a television on the desk. Add them by address. Pair it with
`TV_DISCOVERY=off` to keep your own screens out of the list.

The brand artwork the mock serves lives in `mock/logos` and comes from
[Simple Icons](https://simpleicons.org) (CC0) and Wikimedia Commons. It is
fixture data for the demo screens only; each trademark belongs to its owner.

```
packages/tv-core     the domain
  net/               http, udp, dns, xml, wol, websocket
  discovery/         ssdp, mdns, classify, facts, probe
  drivers/           roku, samsung, lg, sony, philips, sky, cast
  registry.ts        the list, one driver per screen, rescans every 20s
apps/bridge          Bun server: HTTP API, WebSocket, static files
apps/web             React page
```

`bun run typecheck` and `bun run build` should both stay clean.

### Adding a screen family

1. Add the kind to `DeviceKind` in `packages/tv-core/src/types.ts`.
2. Write a driver in `packages/tv-core/src/drivers/` that implements `Driver`.
3. Register it in `drivers/index.ts` with a label in `KIND_NAMES`.
4. Add a rule to `discovery/classify.ts`, and a probe to `discovery/probe.ts`.

Everything except `status`, `sendKey` and `dispose` is optional, so a family
that only answers volume can implement only that.

## What it does not do

- Sky Q does not accept volume or mute commands over the network. Those buttons
  on the Sky remote talk to the TV directly, so they are not on the Sky page.
- Sky Glass and Sky Stream use a different encrypted remote protocol and are not
  driven over port 49160.
- No screen is woken from deep standby except where the set allows it (Sony over
  Wake-on-LAN, and only when its remote start setting is on).
- Cast screens cannot be switched on or off, because the Cast protocol has no
  command for it.
- There is no account, no sync and no history. Pairing keys live in `~/.tv` on
  the machine running the bridge.

## Licence

MIT. See [LICENSE](LICENSE).
