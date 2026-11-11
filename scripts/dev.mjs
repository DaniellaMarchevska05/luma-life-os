import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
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
// Demo is explicitly opted into by this local-only command. Production uses Docker + auth.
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
  ],
  {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, DEMO_MODE: process.env.DEMO_MODE ?? "true" },
  },
);
const frontend = spawn(
  "npm",
  ["--prefix", "frontend", "run", "dev", "--", "--host", "127.0.0.1"],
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
