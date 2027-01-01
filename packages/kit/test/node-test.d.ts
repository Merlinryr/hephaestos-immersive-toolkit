declare module "node:test" {
  export function test(name: string, fn: () => void | Promise<void>): void;
  export default test;
}

declare module "node:assert/strict" {
  type ErrorMatcher = RegExp | Error | (new (...args: never[]) => Error) | ((err: unknown) => boolean);
  const assert: {
    ok(value: unknown, message?: string | Error): asserts value;
    equal<T>(actual: unknown, expected: T, message?: string | Error): asserts actual is T;
    notEqual(actual: unknown, expected: unknown, message?: string | Error): void;
    deepEqual<T>(actual: unknown, expected: T, message?: string | Error): asserts actual is T;
    throws(fn: () => unknown, error?: ErrorMatcher, message?: string | Error): void;
    doesNotThrow(fn: () => unknown, message?: string | Error): void;
    rejects(block: (() => Promise<unknown>) | Promise<unknown>, error?: ErrorMatcher, message?: string | Error): Promise<void>;
    doesNotReject(block: (() => Promise<unknown>) | Promise<unknown>, message?: string | Error): Promise<void>;
  };
  export default assert;
}

declare module "node:fs" {
  export function readdirSync(path: string | URL, options: { recursive: true; encoding: "utf8" }): string[];
  export function readdirSync(path: string | URL): string[];
  export function readFileSync(path: string | URL, encoding: "utf8"): string;
  export function existsSync(path: string | URL): boolean;
  export function mkdtempSync(prefix: string): string;
  export function rmSync(path: string | URL, options?: { recursive?: boolean; force?: boolean }): void;
  export function statSync(path: string | URL): { size: number; isFile(): boolean };
}

declare module "node:os" {
  export function tmpdir(): string;
}

declare module "node:path" {
  export function join(...paths: string[]): string;
}

declare module "node:child_process" {
  export function execFileSync(file: string, args?: string[], options?: { cwd?: string; encoding?: "utf8" }): string;
}

declare module "node:url" {
  export function fileURLToPath(url: URL | string): string;
}

declare module "node:process" {
  const proc: { execPath: string };
  export default proc;
}
