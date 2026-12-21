/**
 * Landing page router — runs on the main thread.
 *
 * Renders GET / via Hono JSX SSR.
 *
 * The landing client bundle must exist at public/client.js before startup.
 * Static files in public/ are served by the top-level app via Hono serveStatic.
 */

import { Hono } from "@hono/hono";
import { html } from "@hono/hono/html";
import type { Client } from "@libsql/client";
import type { Config } from "../config/schema.ts";
import { DirectDbHandle } from "../db/direct.ts";
import { LandingPage } from "../landing/page.tsx";
import { chooseLocale } from "../landing/locale.ts";

const CLIENT_BUNDLE_PATH = "./public/client.js";

/** Warn at startup if the prebuilt landing client bundle is missing. */
async function clientAvailable(): Promise<boolean> {
  try {
    const stat = await Deno.stat(CLIENT_BUNDLE_PATH);
    if (!stat.isFile || !stat.size) {
      console.warn(
        "[landing] public/client.js exists but is not a file; GET /client.js will not be available.",
      );
      return false;
    }
    console.log("[landing] client bundle found at public/client.js");
    return true;
  } catch (err) {
    if (err instanceof Deno.errors.NotFound) {
      console.warn(
        "[landing] public/client.js not found; GET /client.js will return 404 until the bundle is built.",
      );
      return false;
    }
    throw err;
  }
}

export async function buildLandingRouter(
  db: Client,
  config: Config,
): Promise<Hono> {
  const handle = new DirectDbHandle(db);

  const available = await clientAvailable();

  const app = new Hono();

  app.get("/", (c) => {
    const lang = chooseLocale(
      c.req.query("lang"),
      c.req.header("Accept-Language"),
    );
    c.header("Content-Language", lang);
    c.header("Vary", "Accept-Language", { append: true });
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
    c.header(
      "Content-Security-Policy",
      "base-uri 'none'; frame-ancestors 'none'; object-src 'none'; script-src 'self'",
    );
    return c.html(html`
      <!doctype html>${(
        <LandingPage
          db={handle}
          config={config}
          lang={lang}
          available={available}
        />
      )}
    `);
  });

  return app;
}
