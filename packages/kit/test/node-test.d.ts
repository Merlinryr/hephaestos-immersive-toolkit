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
  export function readdirSync(path: URL, options: { recursive: true; encoding: "utf8" }): string[];
  export function readFileSync(path: URL, encoding: "utf8"): string;
}
