import assert from "node:assert/strict";

interface RejectsMatcher {
  toThrow(expected?: string | RegExp): Promise<void>;
  toBeInstanceOf(expected: unknown): Promise<void>;
  toMatchObject(expected: Record<string, unknown>): Promise<void>;
}

interface Matcher {
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toContain(expected: string): void;
  toHaveLength(expected: number): void;
  toBeNull(): void;
  toBeUndefined(): void;
  toBeGreaterThan(expected: number): void;
  toBeInstanceOf(expected: unknown): void;
  toThrow(expected?: string | RegExp): void;
  readonly not: Omit<Matcher, "not">;
}

export function expect(actual: unknown): Matcher & { rejects: RejectsMatcher } {
  const build = (value: unknown, negated: boolean): Omit<Matcher, "not"> => {
    const check = (condition: boolean, message: string): void => {
      if (negated ? condition : !condition) assert.fail(message);
    };
    const match: Omit<Matcher, "not"> = {
      toBe(expected) { assert.strictEqual(value, expected); },
      toEqual(expected) { assert.deepStrictEqual(value, expected); },
      toContain(expected) {
        check(typeof value === "string" && value.includes(expected), `expected ${String(value)} ${negated ? "not " : ""}to contain ${expected}`);
      },
      toHaveLength(expected) {
        check(typeof value === "object" && value !== null && "length" in value && (value as { length: unknown }).length === expected, `unexpected length`);
      },
      toBeNull() { check(value === null, "expected null"); },
      toBeUndefined() { check(value === undefined, "expected undefined"); },
      toBeGreaterThan(expected) {
        check(typeof value === "number" && value > expected, `expected ${String(value)} to be greater than ${expected}`);
      },
      toBeInstanceOf(expected) {
        check(value instanceof (expected as new (...args: never[]) => unknown), "unexpected instance");
      },
      toThrow(expected) {
        let thrown: unknown;
        let didThrow = false;
        try {
          (value as () => unknown)();
        } catch (err) {
          thrown = err;
          didThrow = true;
        }
        check(didThrow, "expected function to throw");
        if (!negated && didThrow && expected !== undefined) {
          const message = thrown instanceof Error ? thrown.message : String(thrown);
          if (typeof expected === "string") assert.ok(message.includes(expected), `expected error to contain ${expected}`);
          else assert.match(message, expected);
        }
      },
    };
    return match;
  };
  const matcher: Matcher & { rejects: RejectsMatcher } = {
    ...build(actual, false),
    get not() { return build(actual, true); },
    rejects: {
      toThrow(expected) {
        return (actual as Promise<unknown>).then(
          () => assert.fail("expected promise to reject"),
          (err: unknown) => {
            const message = err instanceof Error ? err.message : String(err);
            if (typeof expected === "string") assert.ok(message.includes(expected), `expected rejection to contain ${expected}`);
            else if (expected instanceof RegExp) assert.match(message, expected);
          },
        );
      },
      toBeInstanceOf(expected) {
        return (actual as Promise<unknown>).then(
          () => assert.fail("expected promise to reject"),
          (err: unknown) => assert.ok(err instanceof (expected as new (...args: never[]) => unknown), "unexpected rejection type"),
        );
      },
      toMatchObject(expected) {
        return (actual as Promise<unknown>).then(
          () => assert.fail("expected promise to reject"),
          (err: unknown) => {
            for (const [key, value] of Object.entries(expected as Record<string, unknown>)) {
              assert.deepStrictEqual((err as Record<string, unknown>)[key], value);
            }
          },
        );
      },
    },
  };
  return matcher;
}
