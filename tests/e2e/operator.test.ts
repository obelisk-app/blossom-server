import { assertEquals, assertStringIncludes } from "@std/assert";
import { encodeHex } from "@std/encoding/hex";
import {
  finalizeEvent,
  generateSecretKey,
  getPublicKey,
} from "nostr-tools/pure";
import { ConfigSchema } from "../../src/config/schema.ts";
import { initDb } from "../../src/db/client.ts";
import { hasBlob, insertBlob } from "../../src/db/blobs.ts";
import { LocalStorage } from "../../src/storage/local.ts";
import { buildApp } from "../../src/server.ts";
import { policyStore, pruneOptions } from "../../src/admin/policy.ts";

Deno.test("Operator: scoped NIP-98, one-time review, conflict checks, persistent policy and read-only preview", async () => {
  const stateDir = await Deno.makeTempDir();
  const db = await initDb({ url: ":memory:", path: ":memory:" });
  try {
    const secret = generateSecretKey(), other = generateSecretKey();
    const publicKey = getPublicKey(secret);
    const path = stateDir + "/config.json";
    const raw = JSON.stringify({
      referenceAccounts: [getPublicKey(other)],
      manualAllow: [publicKey],
      blocked: [],
      maxHops: 2,
      followRelays: ["wss://example.org"],
    });
    await Deno.mkdir(stateDir + "/wot");
    await Deno.writeTextFile(path, raw);
    await Deno.writeTextFile(
      stateDir + "/wot-graph.json",
      JSON.stringify({ builtAt: 123, truncated: false }),
    );
    const rules = [1, 2].map((i) => ({
      type: "*",
      expiration: i === 1 ? "1 year" : "3 months",
      pubkeysFile: `${stateDir}/wot/tier${i}.txt`,
    }));
    for (const r of rules) {
      await Deno.writeTextFile(r.pubkeysFile, r === rules[0] ? publicKey : "");
    }
    const config = ConfigSchema.parse({
      publicDomain: "example.org",
      operator: { stateDir, publicKey },
      storage: { sandboxBlobs: true, rules, removeWhenNoOwners: true },
      prune: { intervalMs: 600000 },
    });
    const sha256 = "1".repeat(64);
    await insertBlob(db, {
      sha256,
      size: 1,
      uploaded: Math.floor(Date.now() / 1000) - 100 * 86400,
      nip94: null,
      type: "text/plain",
    }, publicKey);
    const app = await buildApp(
      db,
      new LocalStorage(stateDir + "/files"),
      config,
    );
    const origin = "https://example.org";
    const post = (
      action: string,
      data: unknown = {},
      Authorization = "",
      Origin = origin,
    ) =>
      app.request("/admin/" + action, {
        method: "POST",
        headers: { Origin, Authorization, "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
    const page = await app.request("/admin");
    assertEquals(page.status, 200);
    assertEquals(page.headers.get("access-control-allow-origin"), null);
    const html = await page.text();
    assertEquals(html.includes(publicKey), false);
    assertStringIncludes(html, "/operator.js");
    assertEquals((await post("apply")).status, 401);
    assertEquals(
      (await post("challenge", {}, "", "https://elsewhere.example")).status,
      403,
    );
    const challenge = await (await post("challenge")).json();
    const hash = encodeHex(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify(challenge)),
      ),
    );
    const sign = (sk: Uint8Array, offset = 0, url = origin + "/admin/login") =>
      "Nostr " +
      btoa(
        JSON.stringify(
          finalizeEvent({
            kind: 27235,
            content: "",
            created_at: Math.floor(Date.now() / 1000) + offset,
            tags: [["u", url], ["method", "POST"], ["payload", hash]],
          }, sk),
        ),
      );
    for (
      const auth of [
        sign(other),
        sign(secret, -180),
        sign(secret, 0, origin + "/admin/apply"),
        "invalid",
      ]
    ) assertEquals((await post("login", challenge, auth)).status, 403);
    assertEquals(
      (await post("login", { ...challenge, extra: 1 }, sign(secret))).status,
      403,
    );
    const signed = sign(secret);
    const login = await post("login", challenge, signed);
    assertEquals(login.status, 200);
    assertEquals((await post("login", challenge, signed)).status, 403);
    const { token, policy } = await login.json();
    const auth = "Bearer " + token;
    assertEquals(policy.retention.tier2, 90);
    assertEquals(policy.retention.tier1, 365);
    for (
      const unsafe of [
        { referenceAccounts: [] },
        { maxHops: 0 },
        { blocked: [publicKey] },
        { manualAllow: ["malformed"] },
        { retention: { ...policy.retention, tier1: 0 } },
        { followRelays: [] },
      ]
    ) {
      assertEquals(
        (await post("review", { ...policy, ...unsafe }, auth)).status,
        400,
      );
    }
    policy.retention.tier1 = 95;
    const review = await (await post("review", policy, auth)).json();
    assertEquals(review.files, [sha256]);
    assertEquals(await hasBlob(db, sha256), true);
    assertEquals(await Deno.readTextFile(path), raw);
    assertEquals((await post("apply", { id: review.id }, auth)).status, 409);
    const save = () => post("apply", { id: review.id, confirm: true }, auth);
    await Deno.writeTextFile(path, raw + "\n");
    assertEquals((await save()).status, 409);
    await Deno.writeTextFile(path, raw);
    assertEquals((await save()).status, 200);
    assertEquals((await save()).status, 401);
    assertEquals(await hasBlob(db, sha256), true);
    assertEquals(JSON.parse(await Deno.readTextFile(path)).followRelays, [
      "wss://example.org",
    ]);
    assertEquals(
      pruneOptions(config, policyStore(config).read().policy).rules[0]
        .expiration,
      "95 days",
    );
    for await (const f of Deno.readDir(stateDir + "/operator-backups")) {
      assertEquals(
        await Deno.readTextFile(stateDir + "/operator-backups/" + f.name),
        raw,
      );
    }
  } finally {
    db.close();
    await Deno.remove(stateDir, { recursive: true });
  }
});
