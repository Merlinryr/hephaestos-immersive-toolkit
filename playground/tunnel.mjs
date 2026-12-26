// Production build behind a localhost.run SSH tunnel: public HTTPS, which WebGPU needs on other devices.
// The free tier throttles bandwidth, so the dev server (large, unminified modules) is too slow through it.
// localhost.run prints the link and its QR code, and prints both again when the free domain rotates.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { build, preview } from "vite";

const root = fileURLToPath(new URL(".", import.meta.url));
await build({ root, logLevel: "warn", build: { watch: {} } });
const server = await preview({ root, preview: { host: "127.0.0.1", allowedHosts: [".lhr.life"] } });

const { port } = server.httpServer.address();
const options = ["StrictHostKeyChecking=accept-new", "ExitOnForwardFailure=yes", "ServerAliveInterval=30", "LogLevel=ERROR", "Compression=yes"];
const tunnel = spawn("ssh", ["-T", ...options.flatMap((o) => ["-o", o]), "-R", `80:127.0.0.1:${port}`, "nokey@localhost.run"], { stdio: ["ignore", "inherit", "inherit"] });
tunnel.on("error", (e) => {
  console.error(e.code === "ENOENT" ? "ssh not found. Install the OpenSSH client." : e);
  process.exit(1);
});
tunnel.on("exit", (code) => {
  console.error("Tunnel closed.");
  process.exit(code ?? 1);
});
