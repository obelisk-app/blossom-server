import { assertEquals, assertStringIncludes } from "@std/assert";
import { bytes, chooseLocale } from "../../src/landing/locale.ts";
import { buildLandingRouter } from "../../src/routes/landing.tsx";
import { ConfigSchema } from "../../src/config/schema.ts";
import { initDb } from "../../src/db/client.ts";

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
    assertStringIncludes(page, "/blossom.css");
    assertEquals(page.includes("tailwindcss"), false);
    assertEquals(page.includes("/client.js"), false);
  } finally {
    db.close();
  }
});
