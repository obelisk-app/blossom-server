import { assertEquals, assertStringIncludes } from "@std/assert";
import { bytes, chooseLocale } from "../../src/landing/locale.ts";
import { buildLandingRouter } from "../../src/routes/landing.tsx";
import { ConfigSchema } from "../../src/config/schema.ts";
import { initDb } from "../../src/db/client.ts";
import { RuleStore } from "../../src/policy/rule-store.ts";

Deno.test("Landing language honors explicit selection and browser preference weights", () => {
  assertEquals(chooseLocale("pt", "en-US"), "pt");
  assertEquals(
    chooseLocale("constructor", "en;q=0.3,es-AR;q=0.8,pt;q=0"),
    "es",
  );
  assertEquals(chooseLocale(undefined, "zh"), "en");
  assertEquals(bytes(16777216, "en"), "16 MB");
  assertEquals(bytes(0, "pt"), "0 B");
});
Deno.test("Landing hides statistics and uses only current enabled rules", async () => {
  const db = await initDb({ url: ":memory:", path: ":memory:" });
  try {
    const config = ConfigSchema.parse({ landing: { showStats: false } });
    const rules = new RuleStore(config.storage.rules);
    const router = await buildLandingRouter(db, config, { rules });
    rules.apply([{ type: "image/png", expiration: "1 day" }, {
      type: "video/mp4",
      enabled: false,
      expiration: "1 day",
    }]);
    const page = await (await router.request("/?lang=en")).text();
    assertStringIncludes(page, "image/png");
    assertEquals(page.includes("video/mp4"), false);
    assertEquals(page.includes("Server activity"), false);
  } finally {
    db.close();
  }
});
Deno.test("Landing is standards-mode, localized, self-hosted and honors disabled transfers", async () => {
  const db = await initDb({ url: ":memory:", path: ":memory:" });
  try {
    const config = ConfigSchema.parse({
      publicDomain: "localhost",
      upload: { enabled: false },
      mirror: { enabled: false },
      landing: { title: "Test <script>" },
    });
    const router = await buildLandingRouter(db, config);
    const res = await router.request("/?lang=es", {
      headers: { "accept-language": "en" },
    });
    const page = await res.text();
    assertEquals(res.status, 200);
    assertEquals(res.headers.get("content-language"), "es");
    assertEquals(res.headers.get("cache-control"), "no-store");
    assertStringIncludes(page, "<!doctype html>");
    assertStringIncludes(page, 'lang="es"');
    assertStringIncludes(page, "Test &lt;script&gt;");
    assertStringIncludes(page, "no admite subidas");
    assertStringIncludes(page, "/blossom.css?v=6.5.1");
    assertEquals(page.includes("tailwindcss"), false);
    assertEquals(page.includes("/client.js"), false);
  } finally {
    db.close();
  }
});
