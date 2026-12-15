import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
// The separately retained OEM test relies on restricted research outside a clean checkout.
const files = readdirSync(new URL("tests/", root))
  .filter(name => /\.test\.(?:mjs|ts)$/.test(name) && name !== "compatibility.test.mjs")
  .sort()
  .map(name => `tests/${name}`);
const result = spawnSync(process.execPath, ["--test", ...process.argv.slice(2), ...files], { cwd: root, stdio: "inherit" });
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
