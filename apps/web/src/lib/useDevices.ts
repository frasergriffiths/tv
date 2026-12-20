import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, openEvents } from "./api";
import type { Device, NetworkInfo } from "./api";

export type ConnectionState = "connecting" | "live" | "down";

export interface DevicesState {
  devices: Device[];
  connection: ConnectionState;
  scanning: boolean;
  scanned: boolean;
  error: string | null;
  network: NetworkInfo | null;
  rescan: () => Promise<void>;
  addHost: (host: string) => Promise<boolean>;
}

export function useDevices(): DevicesState {
  const [devices, setDevices] = useState<Device[]>([]);
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [scanning, setScanning] = useState(true);
  const [scanned, setScanned] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [network, setNetwork] = useState<NetworkInfo | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;

    api
      .devices()
      .then((result) => {
        if (!alive.current) return;
        setDevices(result.devices);
        setScanned(result.scanned);
        setScanning(!result.scanned);
      })
      .catch(() => {});

    api
      .network()
      .then((info) => {
        if (alive.current) setNetwork(info);
      })
      .catch(() => {});

    const close = openEvents((event) => {
      if (!alive.current || event.type !== "devices") return;
      setDevices(event.devices);
      setScanned(event.scanned);
      setScanning(!event.scanned);
    }, setConnection);

    return () => {
      alive.current = false;
      close();
    };
  }, []);

  const rescan = useCallback(async () => {
    setScanning(true);
    setError(null);
    try {
      setDevices(await api.rescan());
      setScanned(true);
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : "The scan did not finish.");
    } finally {
      setScanning(false);
    }
  }, []);

  const addHost = useCallback(async (host: string) => {
    setError(null);
    try {
      const device = await api.add(host);
      setDevices((current) =>
        current.some((entry) => entry.id === device.id)
          ? current
          : [...current, device].sort((a, b) => a.name.localeCompare(b.name)),
      );
      return true;
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : "That address did not answer.");
      return false;
    }
  }, []);

  return { devices, connection, scanning, scanned, error, network, rescan, addHost };
}
