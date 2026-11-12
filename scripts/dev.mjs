import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

const root = resolve(import.meta.dirname, "..");
const preview = process.argv.includes("--preview");
const configPath = resolve(root, "backend/.env");
const fileEnv = existsSync(configPath)
  ? parseEnv(readFileSync(configPath, "utf8"))
  : {};
const uv = existsSync(`${homedir()}/.local/bin/uv`)
  ? `${homedir()}/.local/bin/uv`
  : "uv";
if (spawnSync(uv, ["--version"], { stdio: "ignore" }).status !== 0) {
  console.error(
    "Install uv first: https://docs.astral.sh/uv/getting-started/installation/",
  );
  process.exit(1);
}
if (!existsSync(resolve(root, "frontend/node_modules"))) {
  console.error(
    "Install frontend dependencies first: npm --prefix frontend ci",
  );
  process.exit(1);
}
if (
  preview &&
  spawnSync("npm", ["--prefix", "frontend", "run", "build"], {
    cwd: root,
    stdio: "inherit",
  }).status !== 0
)
  process.exit(1);
// Both modes bind to loopback. Public production uses Docker, PostgreSQL and HTTPS.
const backend = spawn(
  uv,
  [
    "run",
    "--directory",
    "backend",
    "uvicorn",
    "app.main:app",
    "--host",
    "127.0.0.1",
    "--port",
    "8000",
    "--no-access-log",
  ],
  {
    cwd: root,
    stdio: "inherit",
    env: {
      ...fileEnv,
      ...process.env,
      DEMO_MODE: process.env.DEMO_MODE ?? fileEnv.DEMO_MODE ?? "true",
    },
  },
);
const frontend = spawn(
  "npm",
  [
    "--prefix",
    "frontend",
    "run",
    preview ? "preview" : "dev",
    "--",
    "--host",
    "127.0.0.1",
    "--port",
    "5173",
    "--strictPort",
  ],
  { cwd: root, stdio: "inherit" },
);
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  backend.kill("SIGTERM");
  frontend.kill("SIGTERM");
  setTimeout(() => process.exit(code), 300).unref();
}
for (const child of [backend, frontend]) {
  child.on("error", (error) => {
    console.error(error.message);
    stop(1);
  });
  child.on("exit", (code) => stop(code ?? 1));
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
