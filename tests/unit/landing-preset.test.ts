import { assertEquals } from "@std/assert";
import { UploadIsland } from "../../src/landing/upload-island.tsx";
import { ConfigSchema } from "../../src/config/schema.ts";
import { messages } from "../../src/landing/messages.ts";

Deno.test("landing island exposes optimization preset only when media is enabled", async () => {
  for (const mediaEnabled of [false, true]) {
    for (const optimizeByDefault of [false, true]) {
      const html = String(
        await UploadIsland({
          config: ConfigSchema.parse({ upload: { enabled: true }, media: { enabled: mediaEnabled, optimizeByDefault } }),
          available: true,
          t: messages.en,
        }),
      );
      assertEquals(html.includes(`data-optimize-by-default="${mediaEnabled && optimizeByDefault}"`), true);
    }
  }
});
