// Run the release checks locally. The site has a separate checkout after export.
import { execFileSync, spawnSync } from "node:child_process";
import { delimiter, dirname, join } from "node:path";

const env = { ...process.env, CI: "true", TURBO_TELEMETRY_DISABLED: "1" };
const run = (command, args, extra = {}) =>
  execFileSync(command, args, { stdio: "inherit", env: { ...env, ...extra } });
const npm = (...args) => run("npm", args);
const tool = (...args) => run("npx", ["--no-install", ...args]);
const runtimes = [22, 24].map((major) => {
  const dir =
    process.env[`NODE${major}_BIN`] ??
    (Number(process.versions.node.split(".")[0]) === major ? dirname(process.execPath) : "");
  if (
    !dir ||
    !execFileSync(join(dir, "node"), ["-v"], { encoding: "utf8" }).startsWith(`v${major}.`)
  )
    throw new Error(`Set NODE${major}_BIN to the directory containing node ${major}.`);
  return { PATH: [dir, env.PATH].join(delimiter) };
});

npm("run", "lint");
tool("turbo", "run", "build", "typecheck", "--concurrency=1");
for (const runtime of runtimes)
  run("npx", ["--no-install", "turbo", "run", "test", "--force", "--concurrency=1"], runtime);
for (const script of ["verify", "size", "release:dry", "smoke:install"]) npm("run", script);
npm("run", "sbom", "--", "--check");
npm("audit", "--omit=dev", "--audit-level=high");
npm("audit", "signatures");
const freshness = spawnSync("npm", ["outdated"], { stdio: "inherit", env });
if (freshness.status !== 0 && freshness.status !== 1) throw new Error("npm outdated failed");
run("npx", ["--no-install", "turbo", "run", "test", "--force", "--concurrency=1"], {
  SATRAIN_FUZZ_RUNS: "5000",
});
for (const project of ["chromium", "webkit", "firefox", "mobile-chrome", "mobile-safari", "perf"])
  tool("playwright", "test", `--project=${project}`, "--workers=1");
npm("run", "e2e:next");
npm("run", "e2e:frameworks");
