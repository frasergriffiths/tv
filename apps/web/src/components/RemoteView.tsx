import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Circle,
  CircleAlert,
  CircleHelp,
  FastForward,
  Hash,
  Home,
  Info,
  Menu,
  MousePointerClick,
  Pencil,
  Play,
  Power,
  Rewind,
  Search,
  Square,
  Ticket,
  Tv,
  Type,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { api } from "../lib/api";
import { address, kindLabel } from "../lib/device";
import { useRemote } from "../lib/useRemote";
import { Dialpad } from "./Dialpad";
import { Pad } from "./Pad";
import { VolumeControl } from "./VolumeControl";
import type { App, Device, Key } from "@tv/core";

interface RemoteViewProps {
  device: Device;
}

const SHORTCUTS: Record<string, Key> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  Enter: "select",
  Backspace: "back",
  Escape: "back",
  h: "home",
  "+": "volume_up",
  "=": "volume_up",
  "-": "volume_down",
  m: "mute",
};

const ORDER: Key[] = ["channel_down", "menu", "info", "channel_up"];

const DIALPAD_STORAGE_KEY = "tv:number-pad";

function readDialpadPreference(): boolean {
  try {
    return window.localStorage.getItem(DIALPAD_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

type AppsState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; apps: App[] }
  | { status: "error"; message: string };

export function RemoteView({ device }: RemoteViewProps) {
  const supported = useMemo(() => new Set<Key>(device.keys), [device.keys]);
  const { status, sendKey, sendText, setVolume, launch } = useRemote(device.id);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const [showDialpad, setShowDialpad] = useState(readDialpadPreference);
  const [apps, setApps] = useState<AppsState>({ status: "idle" });
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(device.name);
  const fieldRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const escaped = useRef(false);

  const commitName = async () => {
    if (escaped.current) {
      escaped.current = false;
      setRenaming(false);
      return;
    }
    const next = nameDraft.trim();
    setRenaming(false);
    if (next === device.name) return;
    try {
      await api.rename(device.id, next);
    } catch {
      setNameDraft(device.name);
    }
  };

  const has = (key: Key) => supported.has(key);
  const publishesApps = device.capabilities.includes("apps");
  const canType = device.capabilities.includes("text");
  const canSetVolume = device.capabilities.includes("volume_level");

  useEffect(() => {
    if (!canSetVolume) return;
    void api.refresh(device.id).catch(() => {});
  }, [canSetVolume, device.id]);

  const toggleDialpad = () => {
    setShowDialpad((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(DIALPAD_STORAGE_KEY, String(next));
      } catch {
        /* keep the choice for this page */
      }
      return next;
    });
  };

  useEffect(() => {
    if (!publishesApps) return;
    let alive = true;
    setApps({ status: "loading" });
    api
      .apps(device.id)
      .then((list) => {
        if (alive) setApps({ status: "ready", apps: list });
      })
      .catch((problem: unknown) => {
        if (alive) {
          setApps({
            status: "error",
            message: problem instanceof Error ? problem.message : "The app list did not load.",
          });
        }
      });
    return () => {
      alive = false;
    };
  }, [device.id, publishesApps]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const key = SHORTCUTS[event.key];
      if (!key || !supported.has(key)) return;
      event.preventDefault();
      sendKey(key);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sendKey, supported]);

  const system = [
    { key: "power" as Key, label: "Power", Icon: Power },
    { key: "home" as Key, label: "Home", Icon: Home },
    { key: "back" as Key, label: "Back", Icon: ArrowLeft },
  ].filter((entry) => has(entry.key));

  const transport = [
    { key: "rewind" as Key, label: "Rewind", Icon: Rewind },
    { key: "play_pause" as Key, label: "Play or pause", Icon: Play },
    { key: "fast_forward" as Key, label: "Fast forward", Icon: FastForward },
    { key: "stop" as Key, label: "Stop", Icon: Square },
    { key: "record" as Key, label: "Record", Icon: Circle },
  ].filter((entry) => has(entry.key));

  const volume = [
    { key: "volume_down" as Key, label: "Quieter", Icon: Volume1 },
    { key: "mute" as Key, label: "Mute", Icon: VolumeX },
    { key: "volume_up" as Key, label: "Louder", Icon: Volume2 },
  ].filter((entry) => has(entry.key));

  const extras = [
    { key: "search" as Key, label: "Search", Icon: Search },
    { key: "help" as Key, label: "Help", Icon: CircleHelp },
    { key: "text" as Key, label: "Text", Icon: Type },
    { key: "sky" as Key, label: "Sky", Icon: Tv },
    { key: "box_office" as Key, label: "Box office", Icon: Ticket },
    { key: "interactive" as Key, label: "Interactive", Icon: MousePointerClick },
  ].filter((entry) => has(entry.key));

  const colors = [
    { key: "red" as Key, label: "Red" },
    { key: "green" as Key, label: "Green" },
    { key: "yellow" as Key, label: "Yellow" },
    { key: "blue" as Key, label: "Blue" },
  ].filter((entry) => has(entry.key));

  const channelRow = [
    { key: "channel_down" as Key, label: "Channel −", Icon: ChevronDown },
    { key: "menu" as Key, label: "Menu", Icon: Menu },
    { key: "info" as Key, label: "Info", Icon: Info },
    { key: "channel_up" as Key, label: "Channel +", Icon: ChevronUp },
  ]
    .filter((entry) => has(entry.key))
    .sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));

  const digital = Array.from({ length: 10 }, (_, digit) => has(`digit${digit}` as Key)).some(Boolean);
  const sideIsEmpty = !publishesApps && !canType;

  return (
    <section aria-labelledby="remote-title" className="screen-page" data-solo={sideIsEmpty}>
      <div className="remote-head">
        <div className="screen-head">
          {renaming ? (
            <input
              className="screen-name-input"
              ref={nameRef}
              value={nameDraft}
              onChange={(event) => setNameDraft(event.target.value)}
              onBlur={() => void commitName()}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
                if (event.key === "Escape") {
                  escaped.current = true;
                  event.currentTarget.blur();
                }
              }}
              aria-label="Screen name"
              maxLength={48}
              autoComplete="off"
              spellCheck={false}
            />
          ) : (
            <div className="screen-name-row">
              <h1 className="remote-name" id="remote-title">
                {device.name}
              </h1>
              <button
                type="button"
                className="name-edit"
                aria-label="Rename this screen"
                title="Rename this screen"
                onClick={() => {
                  setNameDraft(device.name);
                  setRenaming(true);
                  window.setTimeout(() => {
                    nameRef.current?.focus();
                    nameRef.current?.select();
                  }, 0);
                }}
              >
                <Pencil aria-hidden="true" strokeWidth={2} />
              </button>
            </div>
          )}
          <p className="remote-meta">
            {kindLabel(device)} at <span className="mono">{address(device)}</span>
          </p>
        </div>
      </div>

      <hr className="section-rule" />

      {device.pairing ? (
        <div className="notice" role="status">
          <p className="notice-title">Allow the remote on the screen</p>
          <p className="notice-body">
            {device.name} is waiting for you to accept a prompt on screen. Press a key once you have allowed it.
          </p>
        </div>
      ) : null}

      {device.power === "standby" ? (
        <div className="notice" role="status">
          <p className="notice-title">In standby</p>
          <p className="notice-body">Press Power and give it a few seconds. Keys may not arrive until it wakes.</p>
        </div>
      ) : null}

      <div className="remote-layout" data-solo={sideIsEmpty}>
        <div className="remote">
          {system.length > 0 ? (
            <div className={`remote-grid span-${12 / system.length}`}>
              {system.map(({ key, label, Icon }) => (
                <button type="button" key={key} className="btn" onClick={() => sendKey(key)}>
                  <Icon aria-hidden="true" size={16} strokeWidth={2} />
                  {label}
                </button>
              ))}
            </div>
          ) : null}

          <div className="remote-sides" data-dialpad={showDialpad ? "true" : "false"}>
            <div className="pad-wrap">
              <Pad supported={supported} onKey={sendKey} />
            </div>
            {digital ? (
              <div className="dialpad-column">
                {showDialpad ? <Dialpad id="remote-dialpad" supported={supported} onKey={sendKey} /> : null}
                <button
                  type="button"
                  className="text-link dialpad-toggle"
                  aria-expanded={showDialpad}
                  aria-controls={showDialpad ? "remote-dialpad" : undefined}
                  onClick={toggleDialpad}
                >
                  <Hash aria-hidden="true" size={16} strokeWidth={2} />
                  {showDialpad ? "Hide number pad" : "Show number pad"}
                </button>
              </div>
            ) : null}
          </div>

          {transport.length > 0 ? (
            <div
              className="transport"
              style={{ gridTemplateColumns: `repeat(${transport.length}, minmax(0, 1fr))` }}
              role="group"
              aria-label="Playback"
            >
              {transport.map(({ key, label, Icon }) => (
                <button
                  type="button"
                  key={key}
                  className="btn-icon"
                  aria-label={label}
                  title={label}
                  onClick={() => sendKey(key)}
                >
                  {key === "stop" ? (
                    <Square aria-hidden="true" size={18} fill="currentColor" strokeWidth={0} />
                  ) : key === "record" ? (
                    <Circle aria-hidden="true" size={17} fill="currentColor" strokeWidth={0} />
                  ) : (
                    <Icon aria-hidden="true" strokeWidth={2} />
                  )}
                </button>
              ))}
            </div>
          ) : null}

          {canSetVolume ? <VolumeControl volume={device.volume} onCommit={setVolume} /> : null}

          {volume.length > 0 ? (
            <div className={`remote-grid span-${12 / volume.length}`} role="group" aria-label="Volume">
              {volume.map(({ key, label, Icon }) => (
                <button type="button" key={key} className="btn" onClick={() => sendKey(key)}>
                  <Icon aria-hidden="true" size={16} strokeWidth={2} />
                  {label}
                </button>
              ))}
            </div>
          ) : null}

          {channelRow.length > 0 ? (
            <div className={`remote-grid span-${12 / channelRow.length}`} role="group" aria-label="Channel">
              {channelRow.map(({ key, label, Icon }) => (
                <button type="button" key={key} className="btn" onClick={() => sendKey(key)}>
                  <Icon aria-hidden="true" size={16} strokeWidth={2} />
                  {label}
                </button>
              ))}
            </div>
          ) : null}

          {extras.length > 0 ? (
            <div className="remote-extras" role="group" aria-label="More remote keys">
              {extras.map(({ key, label, Icon }) => (
                <button type="button" key={key} className="btn btn-extra" onClick={() => sendKey(key)}>
                  <Icon aria-hidden="true" size={16} strokeWidth={2} />
                  {label}
                </button>
              ))}
            </div>
          ) : null}

          {colors.length > 0 ? (
            <div className="color-row" role="group" aria-label="Colour buttons">
              {colors.map(({ key, label }) => (
                <button
                  type="button"
                  key={key}
                  className="color-key"
                  data-color={key}
                  aria-label={label}
                  title={label}
                  onClick={() => sendKey(key)}
                />
              ))}
            </div>
          ) : null}
        </div>

        {sideIsEmpty ? null : (
          <div className="remote-side">
            {publishesApps ? (
              <section aria-labelledby="apps-title" className="apps-panel">
                <h2 className="apps-title" id="apps-title">
                  Apps
                </h2>
                {apps.status === "loading" ? (
                  <p className="helper">
                    <span className="spinner" aria-hidden="true" /> Asking the screen for its apps.
                  </p>
                ) : null}
                {apps.status === "error" ? <p className="status-card">{apps.message}</p> : null}
                {apps.status === "ready" && apps.apps.length === 0 ? (
                  <p className="helper">This screen does not publish a list of apps.</p>
                ) : null}
                {apps.status === "ready" && apps.apps.length > 0 ? (
                  <ul className="app-grid">
                    {apps.apps.map((app) => (
                      <li key={app.id}>
                        <button
                          type="button"
                          className="app-tile"
                          onClick={() => void launch(app.id, app.name)}
                        >
                          <img
                            className="app-tile-icon"
                            src={api.iconUrl(device.id, app.id)}
                            alt=""
                            loading="lazy"
                            onError={(event) => {
                              event.currentTarget.remove();
                            }}
                          />
                          <span className="app-tile-name">{app.name}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ) : null}

            {canType ? (
              typing ? (
                <form
                  className="type-field"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!draft.trim()) return;
                    void sendText(draft);
                    setDraft("");
                    setTyping(false);
                  }}
                >
                  <input
                    ref={fieldRef}
                    type="text"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onBlur={() => {
                      if (!draft.trim()) setTyping(false);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") setTyping(false);
                    }}
                    aria-label="Text to send to the screen"
                    placeholder="Type on the screen"
                    autoComplete="off"
                    autoFocus
                    enterKeyHint="send"
                  />
                </form>
              ) : (
                <button type="button" className="text-link" onClick={() => setTyping(true)}>
                  Type on the screen
                </button>
              )
            ) : null}
          </div>
        )}
      </div>

      <p className="status-line" data-tone={status.tone} role="status">
        {status.tone === "busy" ? <span className="spinner" aria-hidden="true" /> : null}
        {status.tone === "error" ? <CircleAlert aria-hidden="true" strokeWidth={2} /> : null}
        {status.tone === "error" || status.tone === "busy" ? <span>{status.message}</span> : null}
      </p>
      <p className="sr-only" aria-live="polite">
        {status.announcement}
      </p>
    </section>
  );
}
