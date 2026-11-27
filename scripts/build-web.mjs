// Builds the Kata web app (the Studio and the app) and copies its output into web/,
// which the desktop app serves from the PC. The kata repository is found at ../kata,
// or wherever KATA_DIR points.

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const kata = resolve(process.env.KATA_DIR ?? resolve(root, "../kata"));

if (!existsSync(resolve(kata, "package.json"))) {
  console.error(`No kata repository at ${kata}. Set KATA_DIR to its folder.`);
  process.exit(1);
}

console.log(`Building the web app in ${kata}`);
const build = spawnSync("npm", ["run", "build"], { cwd: kata, stdio: "inherit", shell: process.platform === "win32" });
if (build.status !== 0) process.exit(build.status ?? 1);

const out = resolve(root, "web");
rmSync(out, { recursive: true, force: true });
cpSync(resolve(kata, "dist"), out, { recursive: true });
console.log(`Copied the build to ${out}`);
