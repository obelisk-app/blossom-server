/** @jsxImportSource @hono/hono/jsx */
import { Hono } from "@hono/hono";
import { bodyLimit } from "@hono/hono/body-limit";
import { html } from "@hono/hono/html";
import { verifyEvent } from "nostr-tools/pure";
import { nip19 } from "nostr-tools";
import { encodeHex } from "@std/encoding/hex";
import type { Client } from "@libsql/client";
import type { Config } from "../config/schema.ts";
import type { IBlobStorage } from "../storage/interface.ts";
import { DirectDbHandle } from "../db/direct.ts";
import { pruneStorage } from "../prune/prune.ts";
import {
  type Policy,
  PolicySchema,
  policyStore,
  pruneOptions,
} from "../admin/policy.ts";
import { chooseLocale } from "../landing/locale.ts";

interface Session {
  expires: number;
  raw: string;
  review?: { id: string; policy: Policy; expires: number };
}
const digest = async (text: string) =>
  encodeHex(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
  );
const token = () => encodeHex(crypto.getRandomValues(new Uint8Array(32)));
function display(p: Policy) {
  return {
    ...p,
    referenceAccounts: p.referenceAccounts.map((k) => nip19.npubEncode(k)),
    manualAllow: p.manualAllow.map((k) => nip19.npubEncode(k)),
    blocked: p.blocked.map((k) => nip19.npubEncode(k)),
  };
}

export function operatorRouter(
  db: Client,
  storage: IBlobStorage,
  config: Config,
) {
  const app = new Hono();
  const store = policyStore(config);
  const handle = new DirectDbHandle(db);
  const origin = new URL(`https://${config.publicDomain}`).origin;
  const operator = config.operator!.publicKey;
  const challenges = new Map<string, number>();
  const sessions = new Map<string, Session>();
  app.use("*", async (c, next) => {
    c.header("Cache-Control", "private, no-store");
    c.header("Referrer-Policy", "no-referrer");
    c.header("X-Content-Type-Options", "nosniff");
    c.header(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    if (
      c.req.method !== "GET" && c.req.method !== "HEAD" &&
      (c.req.method !== "POST" || c.req.header("Origin") !== origin ||
        c.req.header("Content-Type") !== "application/json")
    ) {
      await c.req.raw.body?.cancel();
      return c.json({ error: "origin" }, 403);
    }
    await next();
  });
  app.use("*", bodyLimit({ maxSize: 128 * 1024 }));
  app.get("/", (c) => {
    const lang = chooseLocale(
      c.req.query("lang"),
      c.req.header("Accept-Language"),
    );
    c.header("Content-Language", lang);
    return c.html(html`<!doctype html>${(
      <html lang={lang}>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width,initial-scale=1" />
          <meta name="robots" content="noindex" />
          <title>Obelisk Blossom · Admin</title>
          <link rel="icon" href="/favicon.ico" />
          <link rel="stylesheet" href="/blossom.css?v=6.5.1" />
          <link rel="stylesheet" href="/signer.css?v=2" />
          <link rel="stylesheet" href="/console.css?v=6.5.1" />
          <link rel="stylesheet" href="/operator.css?v=6.5.1" />
        </head>
        <body>
          <header>
            <nav class="wrap">
              <a href={`/?lang=${lang}`} class="brand">
                <i class="mark" />Obelisk
              </a>
              <div class="langs">
                {["en", "es", "pt"].map((code) => (
                  <a
                    key={code}
                    href={`?lang=${code}`}
                    aria-current={lang === code ? "page" : undefined}
                  >
                    {code.toUpperCase()}
                  </a>
                ))}
              </div>
              <a href={`/?lang=${lang}`} class="button outline">Blossom</a>
            </nav>
          </header>
          <main class="wrap" id="operator">
            <div class="loading">
              <i class="mark" />Blossom
            </div>
          </main>
          <script type="module" src="/operator.js?v=6.5.1-2" />
        </body>
      </html>
    )}`);
  });
  app.post("/challenge", async (c) => {
    await c.req.raw.body?.cancel();
    for (const [k, expires] of challenges) {
      if (expires <= Date.now()) challenges.delete(k);
    }
    if (challenges.size >= 512) return c.json({ error: "busy" }, 429);
    const challenge = token();
    challenges.set(challenge, Date.now() + 60000);
    return c.json({ challenge });
  });
  app.post("/login", async (c) => {
    const body = await c.req.text();
    try {
      const { challenge } = JSON.parse(body);
      const auth = c.req.header("Authorization") ?? "";
      if (
        !auth.startsWith("Nostr ") ||
        (challenges.get(challenge) ?? 0) <= Date.now()
      ) throw Error();
      const event = JSON.parse(atob(auth.slice(6)));
      const tags = [["u", origin + "/admin/login"], ["method", "POST"], [
        "payload",
        await digest(body),
      ]];
      if (
        event.kind !== 27235 || event.pubkey !== operator ||
        !Number.isSafeInteger(event.created_at) ||
        Math.abs(event.created_at - Date.now() / 1000) > 60 ||
        event.content !== "" ||
        JSON.stringify(event.tags) !== JSON.stringify(tags) ||
        !verifyEvent(event) || !challenges.delete(challenge)
      ) throw Error();
    } catch {
      return c.json({ error: "denied" }, 403);
    }
    for (const [k, s] of sessions) {
      if (s.expires <= Date.now()) sessions.delete(k);
    }
    if (sessions.size >= 16) return c.json({ error: "busy" }, 429);
    const id = token();
    const { raw, policy } = store.read();
    const state = {
      token: id,
      npub: nip19.npubEncode(operator),
      policy: display(policy),
      stats: await handle.getStats(),
      ...store.status(),
    };
    sessions.set(id, { expires: Date.now() + 10 * 60000, raw });
    return c.json(state);
  });
  app.post("/:action", async (c) => {
    const auth = c.req.header("Authorization") ?? "";
    const id = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    const session = sessions.get(id);
    if (!session || session.expires <= Date.now()) {
      await c.req.raw.body?.cancel();
      return c.json({ error: "expired" }, 401);
    }
    const action = c.req.param("action");
    const data = await c.req.json().catch(() => null);
    if (action === "logout") {
      sessions.delete(id);
      return c.json({ ok: true });
    }
    const current = store.read();
    if (current.raw !== session.raw) return c.json({ error: "stale" }, 409);
    if (action === "review") {
      session.review = undefined;
      const result = PolicySchema.safeParse(data);
      if (!result.success) return c.json({ error: "invalid" }, 400);
      const policy = result.data;
      const opts = pruneOptions(config, policy);
      const files = new Set<string>();
      if (opts.enabled) {
        const result = await pruneStorage(
          db,
          storage,
          opts.rules,
          opts.ownerless,
          config.prune.batchSize,
          undefined,
          undefined,
          {
            dryRun: true,
            onDeleted: ({ sha256 }) => files.add(sha256),
          },
        );
        if (result.errors) return c.json({ error: "preview unavailable" }, 503);
      }
      const review = { id: token(), policy, expires: Date.now() + 120000 };
      session.review = review;
      return c.json({
        id: review.id,
        policy: display(policy),
        count: files.size,
        files: [...files].slice(0, 50),
      });
    }
    if (action === "apply") {
      const review = session.review;
      if (
        !review || review.expires <= Date.now() || review.id !== data?.id ||
        data.confirm !== true
      ) return c.json({ error: "stale" }, 409);
      if (JSON.stringify(current.policy) === JSON.stringify(review.policy)) {
        return c.json({ error: "unchanged" }, 400);
      }
      sessions.delete(id);
      store.save(current.raw, review.policy);
      console.log("[operator] Reviewed policy saved; prior revision backed up");
      return c.json({ ok: true });
    }
    return c.json({ error: "unknown" }, 404);
  });
  app.all("*", (c) => c.notFound());
  app.onError(() => {
    console.error("[operator] Request failed");
    return new Response("Unavailable", {
      status: 503,
      headers: { "cache-control": "no-store" },
    });
  });
  return app;
}
