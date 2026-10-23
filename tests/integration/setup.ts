import { Client } from "pg";
import { afterEach, expect } from "vitest";

// A transaction owns one connection, and sending it two queries at once is deprecated in pg 8 and
// an error in pg 9. This watches every connection and fails the test that does it.
type Tracked = Client & { inFlight?: number };

const violations: string[] = [];
const original = Client.prototype.query as unknown as (...args: unknown[]) => unknown;

(Client.prototype as unknown as { query: unknown }).query = function patched(
  this: Tracked,
  ...args: unknown[]
) {
  if ((this.inFlight ?? 0) > 0) {
    violations.push(new Error("two queries at once on one connection").stack ?? "");
  }
  const result = original.apply(this, args);
  if (result instanceof Promise) {
    this.inFlight = (this.inFlight ?? 0) + 1;
    const done = () => {
      this.inFlight = (this.inFlight ?? 1) - 1;
    };
    result.then(done, done);
  }
  return result;
};

afterEach(() => {
  const found = violations.splice(0);
  expect(found[0] ?? "", "a connection received two queries at once").toBe("");
});
