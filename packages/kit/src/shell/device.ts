interface Entry<D> {
  device: Promise<D | null>;
  subs: Set<(info: unknown) => void>;
}

interface LostDevice {
  lost: Promise<{ reason?: string }>;
  destroy(): void;
}

// grace: a mount that follows a destroy within this window reuses the device (hand-over, R6)
export function createDevicePool<D extends LostDevice>(request: () => Promise<D | null>, grace = 1000) {
  let entry: Entry<D> | undefined;
  return async (onLost: (info: unknown) => void) => {
    const e = (entry ??= newEntry());
    e.subs.add(onLost);
    const release = () => {
      if (!e.subs.delete(onLost) || e.subs.size) return;
      setTimeout(() => {
        if (e.subs.size) return;
        if (entry === e) entry = undefined;
        e.device.then((d) => d?.destroy(), () => {});
      }, grace);
    };
    const device = await e.device.catch((err) => (release(), Promise.reject(err)));
    if (!device) return void release();
    return { device, release };
  };

  function newEntry(): Entry<D> {
    const e: Entry<D> = {
      subs: new Set(),
      device: request().then(
        (d) => {
          d?.lost.then((info) => {
            if (entry === e) entry = undefined;
            if (info.reason !== "destroyed") for (const f of [...e.subs]) f(info);
          });
          return d;
        },
        (err) => {
          if (entry === e) entry = undefined;
          throw err;
        },
      ),
    };
    return e;
  }
}
