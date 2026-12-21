export type Progress = { loaded: number; total: number; ratio: number; done: boolean; items: Record<string, number> };

export function createPreloader() {
  const weights: Record<string, number> = {};
  const items: Record<string, number> = {};
  const subs = new Set<(p: Progress) => void>();
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const done = new Promise<void>((res, rej) => ((resolve = res), (reject = rej)));
  done.catch(() => {});
  const progress = (): Progress => {
    let loaded = 0;
    let total = 0;
    for (const k in weights) {
      loaded += items[k] * weights[k];
      total += weights[k];
    }
    return { loaded, total, ratio: total ? loaded / total : 1, done: total > 0 && loaded === total, items: { ...items } };
  };
  const emit = () => {
    const p = progress();
    for (const f of subs) f(p);
    if (p.done) resolve();
  };
  return {
    get progress() { return progress(); },
    done,
    onProgress(cb: (p: Progress) => void) {
      subs.add(cb);
      return () => void subs.delete(cb);
    },
    track<T>(name: string, task: (report: (ratio: number) => void) => Promise<T>, weight = 1): Promise<T> {
      weights[name] = weight;
      items[name] = 0;
      const report = (r: number) => {
        items[name] = Math.min(1, Math.max(0, r));
        emit();
      };
      const p = task(report).then((v) => (report(1), v));
      p.catch(reject);
      emit();
      return p;
    },
  };
}

export async function fetchWithProgress(url: string, report: (ratio: number) => void, init?: RequestInit) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const total = +(res.headers.get("content-length") ?? 0);
  if (!res.body || !total) return res.arrayBuffer();
  const reader = res.body.getReader();
  const out = new Uint8Array(total);
  let n = 0;
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    // shortcut: assumes Content-Length is the decoded size; compressed responses fall back to concat below
    if (n + r.value.length > total) return concat(out.subarray(0, n), r.value, reader);
    out.set(r.value, n);
    n += r.value.length;
    report(n / total);
  }
  return out.buffer.slice(0, n);
}

async function concat(head: Uint8Array, first: Uint8Array, reader: ReadableStreamDefaultReader<Uint8Array>) {
  const parts = [head, first];
  for (let r = await reader.read(); !r.done; r = await reader.read()) parts.push(r.value);
  return new Blob(parts as BlobPart[]).arrayBuffer();
}
