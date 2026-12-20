import { ChevronLeft } from "lucide-react";
import { DevicesView } from "./components/DevicesView";
import { LoadingView } from "./components/LoadingView";
import { RemoteView } from "./components/RemoteView";
import { useDevices } from "./lib/useDevices";
import { useSelectedDevice } from "./lib/useSelection";

export function App() {
  const { devices, connection, scanning, scanned, error, network, rescan, addHost } = useDevices();
  const { selectedId, selected, select } = useSelectedDevice(devices);

  const waiting = selectedId !== null && selected === null;
  const booting = !scanned && connection !== "down" && !error;

  if (booting) return <LoadingView />;

  return (
    <div className="app page-col">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="app-header">
        {selected ? (
          <button type="button" className="header-back" onClick={() => select(null)} aria-label="All screens">
            <ChevronLeft aria-hidden="true" size={18} strokeWidth={2} />
          </button>
        ) : null}
        <a
          className="wordmark"
          href="#"
          onClick={(event) => {
            event.preventDefault();
            select(null);
          }}
        >
          tv
        </a>
      </header>

      <main className="app-main" id="main">
        {waiting ? (
          <>
            <div className="page-intro">
              <h1 className="page-title">Looking for that screen.</h1>
              <p className="page-lede">It is not on the network right now. Scanning again in a moment.</p>
            </div>
            <button type="button" className="btn" onClick={() => select(null)}>
              All screens
            </button>
          </>
        ) : selected ? (
          <RemoteView device={selected} />
        ) : (
          <DevicesView
            devices={devices}
            connection={connection}
            scanning={scanning}
            scanned={scanned}
            error={error}
            network={network}
            onSelect={(device) => select(device.id)}
            onRescan={() => void rescan()}
            onAdd={addHost}
          />
        )}
      </main>
    </div>
  );
}
