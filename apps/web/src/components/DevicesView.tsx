import { useState } from "react";
import { ChevronRight, RefreshCw } from "lucide-react";
import { deviceMeta } from "../lib/device";
import type { ConnectionState } from "../lib/useDevices";
import type { Device, NetworkInfo } from "../lib/api";

interface DevicesViewProps {
  devices: Device[];
  connection: ConnectionState;
  scanning: boolean;
  scanned: boolean;
  error: string | null;
  network: NetworkInfo | null;
  onSelect: (device: Device) => void;
  onRescan: () => void;
  onAdd: (host: string) => Promise<boolean>;
}

export function DevicesView({
  devices,
  connection,
  scanning,
  scanned,
  error,
  network,
  onSelect,
  onRescan,
  onAdd,
}: DevicesViewProps) {
  const [adding, setAdding] = useState(false);
  const [host, setHost] = useState("");
  const [busy, setBusy] = useState(false);

  const offline = connection === "down";
  const hasScreens = devices.length > 0;

  const copy = offline
    ? {
        title: "The bridge is not running.",
        lede: "Start it with bun run dev, then reload this page. The app cannot reach the network without it.",
      }
    : hasScreens
      ? {
          title: "Pick a screen.",
          lede: `${devices.length === 1 ? "One screen is" : `${devices.length} screens are`} on your local network. Choose one to take its remote.`,
        }
      : {
          title: "No screens answered.",
          lede: "Nothing on this network replied to a search. Check the screen is on and on the same network, then scan again.",
        };

  return (
    <section aria-labelledby="devices-title">
      <div className="page-intro">
        <h1 className="page-title" id="devices-title">
          {copy.title}
        </h1>
        <p className="page-lede">{copy.lede}</p>
      </div>

      {offline ? null : hasScreens ? (
        <ul className="device-list">
          {devices.map((device) => {
            return (
              <li key={device.id}>
                <button
                  type="button"
                  className="device-card"
                  onClick={() => device.controllable && onSelect(device)}
                  disabled={!device.controllable}
                >
                  <span style={{ minWidth: 0 }}>
                    <span className="device-card-name">{device.name}</span>
                    <span className="device-card-meta">
                      {deviceMeta(device)}
                      {device.controllable ? "" : ", no remote"}
                    </span>
                  </span>
                  {device.controllable ? (
                    <ChevronRight className="device-card-chevron" aria-hidden="true" size={20} strokeWidth={2} />
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="empty-state">
          <ul className="checklist">
            <li>The screen is switched on and not in standby.</li>
            <li>This machine and the screen share a network.</li>
            <li>macOS allowed local network access for the bridge.</li>
          </ul>
          {network && network.addresses.length > 0 ? (
            <p className="helper">This machine is on {network.addresses.map((entry) => entry.address).join(", ")}.</p>
          ) : null}
        </div>
      )}

      <hr className="section-rule" />

      <div className="discovery">
        <div className="discovery-copy">
          <p className="discovery-title">Discovery</p>
          <p className="discovery-state">
            {offline
              ? "Waiting for the bridge."
              : scanning
                ? "Searching the network now."
                : scanned
                  ? `Searching every 20 seconds. Found ${devices.length}.`
                  : "Waiting for the first scan."}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-scan"
          aria-label="Scan again"
          title="Scan again"
          onClick={onRescan}
          disabled={scanning || offline}
        >
          {scanning && !offline ? (
            <span className="spinner" aria-hidden="true" />
          ) : (
            <RefreshCw aria-hidden="true" size={20} strokeWidth={2} />
          )}
        </button>
      </div>

      {error ? (
        <p className="status-line" data-tone="error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="add-area">
        <button
          type="button"
          className="text-link"
          aria-expanded={adding}
          aria-controls="screen-address-field"
          onClick={() => setAdding((open) => !open)}
          disabled={offline}
        >
          {adding ? "Hide the address field" : "Add a screen by address"}
        </button>

        {adding ? (
          <form
            id="screen-address-field"
            className="add-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!host.trim()) return;
              setBusy(true);
              const added = await onAdd(host);
              setBusy(false);
              if (added) setHost("");
            }}
          >
            <label className="field-label" htmlFor="screen-address">
              Network address
            </label>
            <div className="field-row">
              <input
                id="screen-address"
                type="text"
                value={host}
                onChange={(event) => setHost(event.target.value)}
                placeholder="192.168.0.42"
                autoComplete="off"
                inputMode="decimal"
                spellCheck={false}
              />
              <button type="submit" className="btn" disabled={busy || !host.trim()}>
                {busy ? "Adding" : "Add"}
              </button>
            </div>
            <p className="helper">
              For screens that do not advertise themselves, such as Sky Glass or a TV with multicast blocked.
            </p>
          </form>
        ) : null}
      </div>
    </section>
  );
}
