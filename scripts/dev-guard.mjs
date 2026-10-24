#!/usr/bin/env node
/**
 * dev-guard.mjs — fail-closed guard for the F-DX-01 dev-server hazards.
 *
 * Three verified instances of this finding:
 *   1. an orphaned `next dev` kept serving dead chunks → "login looks broken";
 *   2. `npm run build` ran while `next dev` was live → build clobbered the
 *      in-use `.next` → `Cannot find module './chunks/...next.js'`;
 *   3. `next dev` silently fell forward to :3001 while tests/pages still
 *      targeted :3000 (two servers sharing one `.next`).
 *
 * Usage (wired into package.json):
 *   node scripts/dev-guard.mjs predev    — before `next dev`
 *   node scripts/dev-guard.mjs prebuild  — before `next build`
 *
 * Escape hatch: TELCO_SKIP_DEV_GUARD=1 (documented in README §6b) — for the
 * rare case where port 3000 is held by something unrelated to this repo.
 */
import net from "node:net";

const DEV_PORTS = [3000, 3001, 3002];
const mode = process.argv[2];

if (process.env.TELCO_SKIP_DEV_GUARD === "1") {
  console.warn(
    "[dev-guard] TELCO_SKIP_DEV_GUARD=1 — port checks skipped (F-DX-01 protection OFF)."
  );
  process.exit(0);
}

/** Resolves true when something is already listening on the port. */
function inUse(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
    // Fast timeout so a filtered port never hangs the guard.
    socket.setTimeout(1000, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function main() {
  const busy = [];
  for (const port of DEV_PORTS) {
    if (await inUse(port)) busy.push(port);
  }

  if (mode === "prebuild") {
    if (busy.length === 0) {
      process.exit(0);
    }
    console.error(
      `\n[dev-guard] REFUSING TO BUILD: port ${busy.join(", ")} is in use.\n` +
        `  A running dev/build server serves files FROM .next while 'next build'\n` +
        `  rewrites it in place — this broke the app three times (finding F-DX-01).\n\n` +
        `  Fix: stop the dev server first (Ctrl+C or kill the process on port ${busy[0]}),\n` +
        `  then re-run 'npm run build'.\n` +
        `  Escape hatch (only if the port belongs to something unrelated):\n` +
        `  TELCO_SKIP_DEV_GUARD=1 npm run build\n`
    );
    process.exit(1);
  }

  if (mode === "predev") {
    if (busy.length === 0) {
      process.exit(0);
    }
    // Port 3000 busy is the dangerous case: `next dev` would silently fork to
    // 3001+ and two servers would share one `.next`.
    console.error(
      `\n[dev-guard] REFUSING TO START: port ${busy.join(", ")} is already in use.\n` +
        `  Another server (likely a forgotten 'npm run dev') is running. Starting a\n` +
        `  second one makes Next.js silently pick another port while both share the\n` +
        `  same .next directory — the root cause of finding F-DX-01 ("broken login",\n` +
        `  dead chunks, clobbered builds).\n\n` +
        `  Fix: stop the existing server, then run 'npm run dev' again.\n` +
        `  See what is running:  netstat -ano | findstr :${busy[0]}\n` +
        `  Escape hatch (only if the port belongs to something unrelated):\n` +
        `  TELCO_SKIP_DEV_GUARD=1 npm run dev\n`
    );
    process.exit(1);
  }

  console.error(`[dev-guard] unknown mode "${mode}" (expected predev|prebuild)`);
  process.exit(2);
}

main();
