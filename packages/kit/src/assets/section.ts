import type { createPreloader } from "../preload/index.ts";

export type SectionStatus = "idle" | "loading" | "ready" | "error";
export type Section<T> = { load: (report: (ratio: number) => void) => Promise<T>; weight?: number; dispose?: (value: T) => void };
type Entry<T> = { status: SectionStatus; promise?: Promise<T>; value?: T; error?: unknown };

export function createSectionLoader<T>(preloader: Pick<ReturnType<typeof createPreloader>, "track">, sections: Record<string, Section<T>>) {
  const entries = new Map<string, Entry<T>>();
  const get = (id: string) => {
    if (!sections[id]) throw new Error(`section: unknown ${id}`);
    return entries.get(id) ?? { status: "idle" as SectionStatus };
  };
  const load = (id: string): Promise<T> => {
    const prev = get(id);
    if (prev.promise) return prev.promise;
    const s = sections[id];
    const entry: Entry<T> = { status: "loading" };
    entries.set(id, entry);
    entry.promise = preloader.track(id, s.load, s.weight).then(
      (value) => {
        if (entries.get(id) !== entry) {
          s.dispose?.(value);
          return value;
        }
        entry.status = "ready";
        entry.value = value;
        return value;
      },
      (error) => {
        if (entries.get(id) === entry) entries.set(id, { status: "error", error });
        throw error;
      },
    );
    return entry.promise;
  };
  return {
    load,
    status: (id: string) => get(id).status,
    value: (id: string) => get(id).value,
    unload(id: string) {
      const e = get(id);
      entries.delete(id);
      if (e.status === "ready") sections[id].dispose?.(e.value as T);
    },
    observe(element: Element, id: string, opts?: IntersectionObserverInit) {
      if (typeof IntersectionObserver === "undefined") return () => {};
      const io = new IntersectionObserver((list) => {
        if (!list.some((e) => e.isIntersecting)) return;
        io.disconnect();
        load(id).catch(() => {});
      }, opts);
      io.observe(element);
      return () => io.disconnect();
    },
  };
}
