import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export const root = fileURLToPath(new URL("../../", import.meta.url));
export const app = fileURLToPath(new URL("../", import.meta.url));
const stack = resolve(process.env.PATHFINDER_STACK || root);
const cli = process.env.PATHFINDER_SUPABASE_BIN || "supabase";

export function loopbackUrl(input) {
  const url = new URL(input);
  if (!["http:", "https:"].includes(url.protocol) || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || url.username || url.password || url.hash || url.search) {
    throw new Error("Use an HTTP loopback URL without credentials, query, or fragment for local services.");
  }
  return url;
}

function command(args) {
  return execFileSync(cli, [...args, "--workdir", stack], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 20_000_000,
  });
}

export function localStatus({ start = false } = {}) {
  let status;
  try {
    status = JSON.parse(command(["status", "-o", "json"]));
  } catch (error) {
    if (error.code === "ENOENT") throw new Error("Run npm ci to install the Supabase CLI or set PATHFINDER_SUPABASE_BIN.");
    if (!start) throw new Error("The local Supabase instance is unavailable. Run npm run local first.");
    console.info("Starting the local database, Auth, REST and Realtime services…");
    try {
      command(["start", "--exclude", "studio,postgres-meta,storage-api,imgproxy,logflare,vector,supavisor,edge-runtime"]);
      status = JSON.parse(command(["status", "-o", "json"]));
    } catch {
      throw new Error("Local Supabase could not start. Check that Docker is running and that the local Supabase ports are available.");
    }
  }
  loopbackUrl(status.API_URL);
  if (!status.ANON_KEY || !status.SERVICE_ROLE_KEY) {
    throw new Error("A local Supabase API with local development keys is required.");
  }
  return status;
}
