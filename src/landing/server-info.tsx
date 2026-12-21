import type { FC } from "@hono/hono/jsx";
import type { Config, StorageRule } from "../config/schema.ts";
import type { BlobStats } from "../db/blobs.ts";
import { bytes, type Language } from "./locale.ts";
import { messages } from "./messages.ts";

export const ServerInfo: FC<
  {
    config: Config;
    rules: StorageRule[];
    stats: BlobStats | null;
    lang: Language;
  }
> = ({ config, rules, stats, lang }) => {
  const { upload, media } = config;
  const t = messages[lang];
  const types = [...new Set(rules.map((r) => r.type))];
  const info = [
    [t.limit, bytes(upload.maxSize, lang)],
    [t.auth, upload.requireAuth ? t.required : t.optional],
    [t.types, !types.length || types.includes("*") ? t.any : types.join(", ")],
    [t.media, media.enabled ? t.on : t.off],
  ];
  if (media.enabled) {
    const { image, video } = media;
    info.push([t.mediaAuth, media.requireAuth ? t.required : t.optional], [
      t.mediaLimit,
      bytes(media.maxSize, lang),
    ], [
      t.image,
      `${image.outputFormat} · ${image.maxWidth}×${image.maxHeight} · q${image.quality}${
        image.progressive ? " · " + t.progressive : ""
      } · ${image.fps}fps`,
    ], [
      t.video,
      `${video.format} · ${video.videoCodec} · ${video.audioCodec} · ${video.maxHeight}p · ${video.maxFps}fps · q${video.quality}`,
    ]);
  }
  return (
    <aside id="server-info" class="lc-card">
      {stats && (
        <section>
          <h2>
            <i class="icon activity" />
            {t.stats}
          </h2>
          <dl>
            <div>
              <dt>{t.files}</dt>
              <dd>{stats.blobCount.toLocaleString(lang)}</dd>
            </div>
            <div>
              <dt>{t.storage}</dt>
              <dd>{bytes(stats.totalSize, lang)}</dd>
            </div>
            <div>
              <dt>{t.today}</dt>
              <dd>{stats.dailyUploads.toLocaleString(lang)}</dd>
            </div>
          </dl>
        </section>
      )}
      <section>
        <h2>
          <i class="icon settings" />
          {t.info}
        </h2>
        <dl>
          {info.map(([label, value]) => (
            <div>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </aside>
  );
};
