import type { FC } from "@hono/hono/jsx";
import type { Config } from "../config/schema.ts";
import type { Copy } from "./messages.ts";

export const UploadIsland: FC<{ config: Config; available: boolean; t: Copy }> =
  ({ config, available, t }) => {
    const { upload, media, mirror } = config;
    const enabled = upload.enabled || mirror.enabled;
    return (
      <section class="lc-card transfer" aria-label={t.mode}>
        {enabled && available
          ? (
            <>
              <div
                id="upload-root"
                data-upload={String(upload.enabled)}
                data-require-auth={String(upload.requireAuth)}
                data-limit={upload.maxSize}
                data-media-limit={media.maxSize}
                data-media-enabled={String(media.enabled)}
                data-optimize-by-default={String(
                  media.enabled && media.optimizeByDefault,
                )}
                data-media-require-auth={String(media.requireAuth)}
                data-mirror-enabled={String(mirror.enabled)}
                data-mirror-require-auth={String(mirror.requireAuth)}
              >
                <div class="loading" role="status">
                  <i class="mark" />
                  {t.loading}
                </div>
                <p class="load-error" role="alert">{t.unavailable}</p>
                <noscript>{t.js}</noscript>
              </div>
              <script src="/client.js?v=3" defer />
            </>
          )
          : <p role="status">{enabled ? t.unavailable : t.disabled}</p>}
      </section>
    );
  };
