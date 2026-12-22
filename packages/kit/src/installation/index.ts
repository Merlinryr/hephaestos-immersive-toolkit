import type { MountHandle } from "../shell/index.ts";

export type Presence = "active" | "attract";
export type SocketStatus = "connecting" | "open" | "closed";

export function presence(signal: AbortSignal, { after = 60_000, onChange }: { after?: number; onChange?: (state: Presence) => void } = {}) {
  let state: Presence = "attract";
  let timer: ReturnType<typeof setTimeout> | undefined;
  const set = (next: Presence) => {
    if (next !== state) onChange?.((state = next));
  };
  // call it for every custom input event; DOM input wakes on its own
  const wake = () => {
    if (signal.aborted) return;
    clearTimeout(timer);
    timer = setTimeout(set, after, "attract");
    set("active");
  };
  for (const type of ["pointerdown", "pointermove", "keydown", "wheel"]) addEventListener(type, wake, { signal, passive: true });
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  return { get state() { return state; }, wake };
}

// an offline reload ends on the browser error page, where no script can recover
const reloadPage = () => void fetch(location.href, { cache: "no-store" }).then((r) => r.ok && location.reload(), () => {});

// shortcut: runs on the page's own thread, so a crashed or blocked tab needs a restart from the OS
export function watchdog(handle: Pick<MountHandle, "time">, signal: AbortSignal, { timeout = 30_000, reload = reloadPage }: { timeout?: number; reload?: () => void } = {}) {
  let time = handle.time;
  let since = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    if (document.hidden || handle.time !== time) {
      time = handle.time;
      since = now;
    } else if (now - since >= timeout) {
      since = now;
      reload();
    }
  }, Math.min(1000, timeout / 2));
  signal.addEventListener("abort", () => clearInterval(timer), { once: true });
}

// JSON over WebSocket. Messages come from outside: onMessage must validate them.
export function socket(url: string, onMessage: (data: unknown) => void, signal: AbortSignal, { retry = 1000, maxRetry = 15_000 }: { retry?: number; maxRetry?: number } = {}) {
  let status: SocketStatus = "connecting";
  let delay = retry;
  let ws: WebSocket;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const connect = () => {
    status = "connecting";
    ws = new WebSocket(url);
    ws.onopen = () => {
      status = "open";
      delay = retry;
    };
    ws.onmessage = (e) => {
      let data: unknown;
      try { data = JSON.parse(e.data); } catch { return; }
      if (!signal.aborted) onMessage(data);
    };
    ws.onclose = () => {
      status = "closed";
      if (signal.aborted) return;
      timer = setTimeout(connect, delay);
      delay = Math.min(delay * 2, maxRetry);
    };
  };
  if (!signal.aborted) connect();
  signal.addEventListener("abort", () => {
    clearTimeout(timer);
    ws?.close();
  }, { once: true });
  return { get status() { return status; } };
}
