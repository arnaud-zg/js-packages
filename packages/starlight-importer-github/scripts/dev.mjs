// pnpm docs:dev: this repository's docs as a local Starlight site that follows every save. A page
// with something to fix keeps its last good version, and the terminal says what to fix.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const here = path.resolve(import.meta.dirname, "..");
const root = path.resolve(here, "../..");
const site = path.join(here, "site");

const run = () => spawnSync("pnpm", ["-s", "run", "docs"], { cwd: here, stdio: "inherit" });

let timer;
const later = () => {
  clearTimeout(timer);
  timer = setTimeout(run, 100);
};

run();
fs.watch(path.join(root, "docs"), { recursive: true }, later);
for (const name of fs.readdirSync(path.join(root, "packages"))) {
  const readme = path.join(root, "packages", name, "README.md");
  if (fs.existsSync(readme)) fs.watch(readme, later);
}

// Astro may hand its server to the background and return at once: the watcher keeps running
// either way, and Ctrl-C stops both.
const astro = spawn("pnpm", ["exec", "astro", "dev", "--root", site], {
  cwd: here,
  stdio: "inherit",
});
astro.on("exit", (code) => {
  if (code) process.exit(code);
});
process.on("SIGINT", () => {
  spawnSync("pnpm", ["exec", "astro", "dev", "stop", "--root", site], {
    cwd: here,
    stdio: "inherit",
  });
  process.exit(0);
});
