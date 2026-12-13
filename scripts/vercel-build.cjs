const { spawnSync } = require("node:child_process");

function run(script, args) {
  const result = spawnSync(process.execPath, [require.resolve(script), ...args], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// Schema changes are additive and must complete before production can serve the new routes.
if (process.env.VERCEL_ENV === "production") {
  run("tsx/cli", ["scripts/migrate.ts"]);
}
run("next/dist/bin/next", ["build"]);
