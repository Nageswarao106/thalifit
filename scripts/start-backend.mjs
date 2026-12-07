#!/usr/bin/env node
/**
 * Production entrypoint for the single-container ("all services, one instance") deployment
 * used on free tiers. Services stay separate processes with separate schemas and listen
 * only on loopback; the gateway is the only public port ($PORT).
 */
import { runAll } from "./run-services.mjs";

await runAll({ mode: "dist", env: {}, gatewayPort: Number(process.env.PORT ?? 8080) });
