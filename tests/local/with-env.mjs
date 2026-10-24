// Runs a command with the local environment: values from .env.localdev (created from the example
// on first use), a separate Next build directory, and the production .env.local left out.
// Usage: node tests/local/with-env.mjs [--real-tmdb] <command> [args...]
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";

const args = process.argv.slice(2);
const realTmdb = args[0] === "--real-tmdb";
if (realTmdb) {
  args.shift();
}
if (args.length === 0) {
  console.error("Usage: with-env.mjs [--real-tmdb] <command> [args...]");
  process.exit(2);
}

if (!existsSync(".env.localdev")) {
  copyFileSync(".env.localdev.example", ".env.localdev");
  console.log("Created .env.localdev from .env.localdev.example");
}

const env = { ...process.env, ...parseEnv(readFileSync(".env.localdev", "utf8")) };
env.NEXT_DIST_DIR = ".next-local";

// Lets the end-to-end suite run next to a development server on 3001. Cookies and the origin
// check follow APP_URL, so it has to move with the port.
if (process.env.LOCAL_PORT) {
  env.APP_URL = `http://localhost:${process.env.LOCAL_PORT}`;
}

if (realTmdb) {
  // Real catalogue: the personal token comes from .env.local, the base URL falls back to TMDB.
  const token = existsSync(".env.local")
    ? parseEnv(readFileSync(".env.local", "utf8")).TMDB_API_TOKEN
    : undefined;
  if (!token) {
    console.error("--real-tmdb needs TMDB_API_TOKEN in .env.local");
    process.exit(1);
  }
  env.TMDB_API_TOKEN = token;
  delete env.TMDB_API_BASE_URL;
}

// Next rewrites tsconfig.json on startup when the build directory is not .next.
const tsconfig = readFileSync("tsconfig.json", "utf8");
const restoreTsconfig = () => {
  if (readFileSync("tsconfig.json", "utf8") !== tsconfig) {
    writeFileSync("tsconfig.json", tsconfig);
  }
};

const child = spawn("pnpm", ["exec", ...args], { env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
child.on("exit", (code) => {
  restoreTsconfig();
  process.exit(code ?? 1);
});
