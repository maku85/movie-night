import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe("browser dialogs", () => {
  it("are not used anywhere in the app: confirmations are AlertDialog, feedback is a toast", () => {
    const offenders = sourceFiles("src").filter((file) =>
      /\b(?:window\.)?(?:confirm|alert|prompt)\s*\(/.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
