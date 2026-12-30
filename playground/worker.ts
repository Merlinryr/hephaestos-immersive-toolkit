export const LAB_URL = "https://merlinroyer.com/lab";

export const HOSTS: Record<string, string> = {
  "veil.merlinroyer.com": "veil",
  "silpom.merlinroyer.com": "silpom",
  "fog.merlinroyer.com": "ground-fog",
};

export interface Env {
  ASSETS: {
    fetch(input: Request | string | URL): Promise<Response>;
  };
}

export function resolveExperiment(hostname: string): string | undefined {
  const host = hostname.toLowerCase();
  if (Object.hasOwn(HOSTS, host)) return HOSTS[host];
  if (host.endsWith(".localhost")) {
    const label = host.slice(0, -".localhost".length);
    const key = `${label}.merlinroyer.com`;
    if (Object.hasOwn(HOSTS, key)) return HOSTS[key];
  }
  return undefined;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    }

    const url = new URL(request.url);
    const slug = resolveExperiment(url.hostname);
    if (!slug) return Response.redirect(LAB_URL, 302);

    if (url.pathname === "/index.html") {
      return Response.redirect(new URL(`/${url.search}`, url.origin).toString(), 308);
    }
    if (url.pathname !== "/") {
      return new Response("Not Found", { status: 404 });
    }

    const target = new URL(`/experiments/${slug}/index.html`, url.origin);
    const response = await env.ASSETS.fetch(new Request(target, { method: request.method, headers: request.headers }));
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "public, max-age=0, must-revalidate");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  },
};
