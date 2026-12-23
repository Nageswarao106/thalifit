#!/usr/bin/env node
/**
 * Zero-dependency server for the built Angular app — used for local production previews and
 * the self-hosted Docker image. Mirrors vercel.json exactly:
 *   /api/*  → proxied to the gateway (GATEWAY_URL), so session cookies stay first-party
 *   files   → dist/browser (pre-rendered pages at <route>/index.html)
 *   other   → index.csr.html (browser-rendered, signed-in routes)
 * and sends the same security headers (CSP etc.). Set HSTS=1 when served over HTTPS.
 */
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { extname, join, resolve, sep } from "node:path";

const app = new URL("..", import.meta.url).pathname;
const root = resolve(app, "dist/browser");
const gateway = new URL(process.env.GATEWAY_URL ?? "http://localhost:8080");
const port = Number(process.env.PORT ?? 3000);
const hsts = process.env.HSTS === "1";

const vercel = JSON.parse(readFileSync(join(app, "vercel.json"), "utf8"));
const security = Object.fromEntries(
  vercel.headers[0].headers
    .filter((h) => hsts || h.key !== "Strict-Transport-Security")
    .map((h) => [h.key, hsts ? h.value : h.value.replace("; upgrade-insecure-requests", "")]),
);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff", ".txt": "text/plain; charset=utf-8", ".json": "application/json", ".ico": "image/x-icon" };

/** Resolve a URL path to a file inside dist/browser (never outside it). */
function lookup(pathname) {
  for (const rel of [pathname, join(pathname, "index.html")]) {
    const abs = resolve(root, `.${rel}`);
    if ((abs === root || abs.startsWith(root + sep)) && existsSync(abs) && statSync(abs).isFile()) return abs;
  }
  return null;
}

function proxy(req, res, path) {
  const client = gateway.protocol === "https:" ? https : http;
  const headers = { ...req.headers, host: gateway.host, "x-forwarded-host": req.headers.host ?? "", "x-forwarded-proto": hsts ? "https" : "http" };
  const upstream = client.request({ protocol: gateway.protocol, hostname: gateway.hostname, port: gateway.port, path, method: req.method, headers }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
  });
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502, { "content-type": "application/json" });
    res.end('{"error":{"code":"GATEWAY_UNAVAILABLE","message":"Service temporarily unavailable"}}');
  });
  req.pipe(upstream);
}

http
  .createServer((req, res) => {
    let url;
    try {
      url = new URL(req.url ?? "/", "http://localhost");
      decodeURIComponent(url.pathname);
    } catch {
      return void res.writeHead(400).end();
    }
    if (url.pathname.startsWith("/api/")) return proxy(req, res, url.pathname.slice(4) + url.search);
    if (req.method !== "GET" && req.method !== "HEAD") return void res.writeHead(405, { allow: "GET, HEAD" }).end();
    const file = lookup(decodeURIComponent(url.pathname)) ?? join(root, "index.csr.html");
    const hashed = /-[A-Za-z0-9_-]{8,}\.(js|css|woff2)$/.test(file);
    res.writeHead(200, {
      ...security,
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
      "cache-control": hashed ? "public, max-age=31536000, immutable" : "no-cache",
    });
    if (req.method === "HEAD") return void res.end();
    createReadStream(file).pipe(res);
  })
  .listen(port, () => console.warn(`ThaliFit web on http://localhost:${port} (API → ${gateway.origin})`));
