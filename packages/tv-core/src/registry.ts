import { searchSsdp } from "./discovery/ssdp.ts";
import { searchMdns } from "./discovery/mdns.ts";
import { classifyCast, classifySsdp } from "./discovery/classify.ts";
import { readDescription } from "./discovery/describe.ts";
import { readFacts } from "./discovery/facts.ts";
import { probeHost, probePort } from "./discovery/probe.ts";
import { KIND_NAMES, createDriver } from "./drivers/index.ts";
import { DeviceError } from "./types.ts";
import type { App, CredentialStore, Device, DeviceKind, Driver, DriverHints, Key } from "./types.ts";

interface Candidate {
  kind: DeviceKind;
  host: string;
  serial?: string;
  name?: string;
  model?: string;
  location?: string;
  port?: number;
  ssdpHeaders?: Record<string, string>;
  txt?: Record<string, string>;
  discoveredBy: Set<"ssdp" | "mdns" | "manual">;
}

interface Entry {
  device: Device;
  driver?: Driver;
  hints: DriverHints;
  discoveredName: string;
}

const HTTP_STATUS_KINDS = new Set<DeviceKind>(["roku", "samsung", "sony", "philips"]);
const STALE_AFTER_MS = 45_000;

export interface RegistryOptions {
  store?: CredentialStore;
  onChange?: (devices: Device[]) => void;
  onLog?: (line: string) => void;
  scanIntervalMs?: number;
  /** Set false to drive the list only through `addHost`, which the mock screens need. */
  discover?: boolean;
}

export class DeviceRegistry {
  private entries = new Map<string, Entry>();
  private scanning?: Promise<Device[]>;
  private timer?: ReturnType<typeof setInterval>;
  private manual = new Set<string>();
  private completedScan = false;

  constructor(private readonly options: RegistryOptions = {}) {}

  get hasScanned(): boolean {
    return this.completedScan;
  }

  list(): Device[] {
    return [...this.entries.values()]
      .map((entry) => entry.device)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private get(id: string): Entry {
    const entry = this.entries.get(id);
    if (!entry) throw new DeviceError("That screen is no longer on the network.", "unreachable");
    return entry;
  }

  private emit(): void {
    this.options.onChange?.(this.list());
  }

  private log(line: string): void {
    this.options.onLog?.(line);
  }

  scan(): Promise<Device[]> {
    if (this.scanning) return this.scanning;
    this.scanning = this.runScan().finally(() => {
      this.scanning = undefined;
    });
    return this.scanning;
  }

  private async runScan(): Promise<Device[]> {
    const [ssdp, mdns] = await Promise.all([searchSsdp(2600), searchMdns(2600)]);
    const candidates = this.collect(ssdp, mdns);

    const seen = new Set<string>();
    await Promise.all(
      [...candidates.values()].map(async (candidate) => {
        seen.add(await this.register(candidate));
      }),
    );

    for (const [id, entry] of this.entries) {
      if (seen.has(id) || this.manual.has(entry.device.host)) continue;
      if (Date.now() - entry.device.lastSeen > STALE_AFTER_MS) {
        entry.driver?.dispose();
        this.entries.delete(id);
        this.log(`${entry.device.name} left the network.`);
      }
    }

    this.completedScan = true;
    this.emit();
    void this.refreshStatuses();
    return this.list();
  }

  private collect(ssdp: Awaited<ReturnType<typeof searchSsdp>>, mdns: Awaited<ReturnType<typeof searchMdns>>) {
    const candidates = new Map<string, Candidate>();

    for (const result of ssdp) {
      const identity = classifySsdp(result);
      if (identity.kind === "unsupported") continue;
      const existing = candidates.get(result.host);
      if (existing && existing.kind !== "unsupported") {
        existing.discoveredBy.add("ssdp");
        continue;
      }
      candidates.set(result.host, {
        kind: identity.kind,
        host: result.host,
        serial: identity.serial,
        location: result.location,
        ssdpHeaders: result.headers,
        discoveredBy: new Set(["ssdp"]),
      });
    }

    for (const result of mdns) {
      const host = result.addresses[0];
      if (!host) continue;
      const existing = candidates.get(host);

      if (result.service === "googlecast" || result.service === "samsungmsf") {
        if (existing) {
          existing.discoveredBy.add("mdns");
          existing.txt = result.txt;
          continue;
        }
        const identity =
          result.service === "samsungmsf"
            ? { kind: "samsung" as DeviceKind, serial: result.txt.id }
            : classifyCast(result.txt);
        candidates.set(host, {
          kind: identity.kind,
          host,
          serial: identity.serial,
          name: result.txt.fn ?? result.name,
          model: result.txt.md,
          port: result.port,
          txt: result.txt,
          discoveredBy: new Set(["mdns"]),
        });
        continue;
      }

      if (existing) existing.discoveredBy.add("mdns");
    }

    return candidates;
  }

  private async register(candidate: Candidate): Promise<string> {
    let name = candidate.name;
    let model = candidate.model;

    if (!name || !model) {
      const [description, facts] = await Promise.all([
        readDescription(candidate.location),
        readFacts(candidate.kind, candidate.host),
      ]);
      name = facts.name ?? name ?? description.friendlyName;
      model = facts.model ?? model ?? description.modelName;
    }

    const id = `${candidate.kind}:${candidate.serial ?? (candidate.port ? `${candidate.host}:${candidate.port}` : candidate.host)}`;
    this.upsert(id, candidate, name, model);
    return id;
  }

  private upsert(id: string, candidate: Candidate, name: string | undefined, model: string | undefined): void {
    const existing = this.entries.get(id);
    const driver =
      existing?.driver ??
      createDriver(candidate.kind, {
        host: candidate.host,
        port: candidate.port,
        name: name ?? KIND_NAMES[candidate.kind],
        model,
        serial: candidate.serial,
        ssdpHeaders: candidate.ssdpHeaders,
        txt: candidate.txt,
        store: this.options.store,
      });

    const discoveredName = name?.trim() || existing?.discoveredName || `${KIND_NAMES[candidate.kind]} screen`;
    const custom = this.options.store?.get(`name:${id}`);

    this.entries.set(id, {
      discoveredName,
      device: {
        id,
        name: custom?.trim() || discoveredName,
        kind: candidate.kind,
        model,
        host: candidate.host,
        port: candidate.port,
        power: existing?.device.power ?? "unknown",
        volume: existing?.device.volume,
        controllable: Boolean(driver),
        capabilities: driver?.capabilities ?? [],
        keys: [...(driver?.keys ?? [])],
        discoveredBy: [...candidate.discoveredBy],
        lastSeen: Date.now(),
        pairing: existing?.device.pairing,
        note: driver ? undefined : `Found on the network, but ${KIND_NAMES[candidate.kind]} remote control is not supported yet.`,
      },
      driver,
      hints: {
        host: candidate.host,
        port: candidate.port,
        name: name ?? KIND_NAMES[candidate.kind],
        model,
        serial: candidate.serial,
        ssdpHeaders: candidate.ssdpHeaders,
        txt: candidate.txt,
        store: this.options.store,
      },
    });

    if (!existing) this.log(`Found ${name ?? candidate.host} at ${candidate.host}.`);
  }

  /** Adds a screen the user names by address, for sets that never advertise. */
  async addHost(input: string): Promise<Device> {
    const [rawHost, rawPort] = input.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "").split(":");
    const address = rawHost || input.trim();
    const port = rawPort ? Number(rawPort) : undefined;
    const answer = port ? await probePort(address, port) : await probeHost(address);
    if (!answer) throw new DeviceError(`Nothing answered at ${address}. Check the address and try again.`, "unreachable");

    const candidates = new Map<string, Candidate>([
      [
        address,
        {
          kind: answer.kind,
          host: address,
          name: answer.name,
          model: answer.model,
          port,
          discoveredBy: new Set(["manual"]),
        },
      ],
    ]);
    const ids: string[] = [];
    for (const candidate of candidates.values()) ids.push(await this.register(candidate));
    for (const id of ids) this.manual.add(this.entries.get(id)!.device.host);
    this.emit();
    void this.refreshStatuses();

    const device = this.list().find((entry) => entry.host === address);
    if (!device) throw new DeviceError(`Nothing answered at ${address}.`, "unreachable");
    return device;
  }

  /** Gives a screen a name of your own; an empty name restores the one it reports. */
  rename(id: string, name: string): Device {
    const entry = this.get(id);
    const clean = name.trim();
    if (clean) {
      this.options.store?.set(`name:${id}`, clean);
      entry.device.name = clean;
    } else {
      this.options.store?.set(`name:${id}`, "");
      entry.device.name = entry.discoveredName;
    }
    this.emit();
    return entry.device;
  }

  async refreshStatuses(): Promise<void> {
    await Promise.all(
      [...this.entries.values()].map(async (entry) => {
        if (!HTTP_STATUS_KINDS.has(entry.device.kind) || !entry.driver) return;
        try {
          const status = await Promise.race([
            entry.driver.status(),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 2500)),
          ]);
          if (status.power) entry.device.power = status.power;
          if (status.volume) entry.device.volume = status.volume;
        } catch {
          entry.device.power = "standby";
        }
      }),
    );
    this.emit();
  }

  async refreshDevice(id: string): Promise<Device> {
    const entry = this.get(id);
    if (entry.driver) {
      try {
        const status = await entry.driver.status();
        if (status.power) entry.device.power = status.power;
        if (status.volume) entry.device.volume = status.volume;
        const pairing = (entry.driver as { isPairing?: () => boolean }).isPairing;
        if (pairing) entry.device.pairing = pairing.call(entry.driver);
      } catch (error) {
        if (error instanceof DeviceError && error.code === "pairing") entry.device.pairing = true;
        if (error instanceof DeviceError && error.code === "unreachable") entry.device.power = "standby";
      }
    }
    this.emit();
    return entry.device;
  }

  private async afterCommand(id: string): Promise<void> {
    const entry = this.get(id);
    if (entry.device.power === "standby") entry.device.power = "on";
    void this.refreshDevice(id).catch(() => {});
  }

  async sendKey(id: string, key: Key): Promise<void> {
    const entry = this.get(id);
    if (!entry.driver) throw new DeviceError(entry.device.note ?? "That screen cannot be controlled.", "unsupported");
    if (entry.driver.connect) await entry.driver.connect();
    await entry.driver.sendKey(key);
    await this.afterCommand(id);
  }

  async sendText(id: string, text: string): Promise<void> {
    const entry = this.get(id);
    if (!entry.driver?.sendText) throw new DeviceError("That screen does not accept typed text.", "unsupported");
    await entry.driver.sendText(text);
    await this.afterCommand(id);
  }

  async setVolume(id: string, level: number): Promise<void> {
    const entry = this.get(id);
    if (!entry.driver?.setVolume) throw new DeviceError("That screen cannot set its volume from here.", "unsupported");
    await entry.driver.setVolume(level);
    const current = entry.device.volume;
    const max = current?.max && current.max > 0 ? current.max : 100;
    entry.device.volume = {
      ...current,
      max,
      level: Math.min(max, Math.max(0, Math.round(level))),
    };
    this.emit();
    await this.afterCommand(id);
  }

  async setMuted(id: string, muted: boolean): Promise<void> {
    const entry = this.get(id);
    if (!entry.driver?.setMuted) throw new DeviceError("That screen cannot be muted from here.", "unsupported");
    await entry.driver.setMuted(muted);
    await this.afterCommand(id);
  }

  async setPower(id: string, on: boolean): Promise<void> {
    const entry = this.get(id);
    if (!entry.driver?.setPower) throw new DeviceError("That screen only answers its own remote for power.", "unsupported");
    await entry.driver.setPower(on);
    entry.device.power = on ? "on" : "standby";
    this.emit();
    setTimeout(() => void this.refreshDevice(id).catch(() => {}), 2500);
  }

  async apps(id: string): Promise<App[]> {
    const entry = this.get(id);
    if (!entry.driver?.listApps) throw new DeviceError("That screen does not publish its apps.", "unsupported");
    return entry.driver.listApps();
  }

  async appIcon(id: string, appId: string): Promise<{ data: Uint8Array; type: string } | undefined> {
    const entry = this.get(id);
    return entry.driver?.appIcon ? entry.driver.appIcon(appId) : undefined;
  }

  async launch(id: string, appId: string): Promise<void> {
    const entry = this.get(id);
    if (!entry.driver?.launchApp) throw new DeviceError("That screen does not launch apps from here.", "unsupported");
    await entry.driver.launchApp(appId);
    await this.afterCommand(id);
  }

  start(): void {
    if (this.timer) return;
    if (this.options.discover === false) {
      this.completedScan = true;
      this.emit();
      return;
    }
    const tick = () => {
      this.scan().catch((error: unknown) => {
        this.log(`Scan failed: ${error instanceof Error ? error.message : String(error)}`);
      });
    };
    void this.scan().catch((error: unknown) => {
      this.log(`Scan failed: ${error instanceof Error ? error.message : String(error)}`);
    });
    this.timer = setInterval(tick, this.options.scanIntervalMs ?? 20_000);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    for (const entry of this.entries.values()) entry.driver?.dispose();
    this.entries.clear();
  }
}
