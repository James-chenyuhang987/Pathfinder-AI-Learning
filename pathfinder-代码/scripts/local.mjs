import { spawn } from "node:child_process";
import { build, createServer, preview } from "vite";
import { app, root, localStatus, loopbackUrl } from "./local-stack.mjs";

const { API_URL, ANON_KEY, SERVICE_ROLE_KEY, MAILPIT_URL, INBUCKET_URL } = localStatus({ start: true });
const port = Number(process.env.PATHFINDER_PORT || 5173);
const edgePort = Number(process.env.PATHFINDER_EDGE_PORT || 54881);
const origin = "http://127.0.0.1:" + port;
const edgeOrigin = "http://127.0.0.1:" + edgePort;
const modelUrl = loopbackUrl(process.env.PATHFINDER_MODEL_URL || "http://127.0.0.1:11434/v1");
const protocol = process.env.PATHFINDER_MODEL_PROTOCOL || (process.env.PATHFINDER_MODEL_URL ? "openai" : "ollama");
if (!["ollama", "openai"].includes(protocol)) throw new Error("PATHFINDER_MODEL_PROTOCOL must be ollama or openai.");

const backend = spawn(process.env.PATHFINDER_DENO_BIN || "deno", [
  "run", "--node-modules-dir=none", "--no-lock", "--allow-env", "--allow-net=" + [new URL(API_URL).host, modelUrl.host, new URL(edgeOrigin).host].join(","),
  "supabase/functions/ai/index.ts",
], {
  cwd: root, stdio: "inherit",
  env: {
    ...process.env, PATHFINDER_LOCAL_EDGE_PORT: String(edgePort), ALLOWED_ORIGINS: origin,
    SUPABASE_URL: API_URL, SUPABASE_ANON_KEY: ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY,
    AI_API_KEY: "local-model", AI_BASE_URL: modelUrl.href,
    AI_MODEL: process.env.PATHFINDER_MODEL || "qwen3:4b",
    AI_JSON_SCHEMA_MODE: "enabled",
    AI_PROTOCOL: protocol,
  },
});

let server;
let closing = false;
async function stop(code) {
  if (closing) return;
  closing = true;
  backend.kill("SIGTERM");
  await server?.close();
  process.exitCode = code;
}
process.once("SIGINT", () => void stop(0));
process.once("SIGTERM", () => void stop(0));
backend.once("error", () => { console.error("Could not start the local Deno service."); void stop(1); });
backend.once("exit", (code) => { if (!closing) void stop(code || 1); });

try {
  process.env.VITE_SUPABASE_URL = origin;
  process.env.VITE_SUPABASE_ANON_KEY = ANON_KEY;
  const inbox = MAILPIT_URL || INBUCKET_URL;
  process.env.VITE_PASSWORD_RECOVERY = inbox && process.env.PATHFINDER_LOCAL_RECOVERY !== "false" ? "true" : "false";
  if (inbox && process.env.VITE_PASSWORD_RECOVERY === "true") {
    console.info("Local test inbox • " + loopbackUrl(inbox).origin);
  }
  process.env.VITE_GITHUB_LOGIN = process.env.PATHFINDER_LOCAL_GITHUB === "true" ? "true" : "false";
  const proxy = {
    "/functions/v1/ai": { target: edgeOrigin },
    "/auth/v1/": { target: API_URL, changeOrigin: true },
    "/rest/v1/": { target: API_URL, changeOrigin: true },
    "/realtime/v1/": { target: API_URL, changeOrigin: true, ws: true },
  };
  const listen = { host: "127.0.0.1", port, strictPort: true, proxy };
  const config = { root: app, envFile: false, base: "/" };
  if (process.argv.includes("--preview")) {
    // Keep local, temporary keys out of the publishable dist directory.
    const options = { ...config, build: { outDir: ".local-preview" }, preview: listen };
    await build(options);
    if (!closing) server = await preview(options);
  } else {
    server = await createServer({
      ...config,
      server: {
        ...listen,
        hmr: process.env.PATHFINDER_NO_HMR === "1" ? false : undefined,
        watch: { ignored: ["**/test-results/**", "**/playwright-report/**", "**/e2e/**", "**/.local-preview/**"] },
      },
    });
    if (!closing) await server.listen();
  }
  if (closing) await server?.close();
  else console.info("Pathfinder • " + origin);
} catch (error) {
  await stop(1);
  throw error;
}
