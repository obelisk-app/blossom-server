import type { FC } from "@hono/hono/jsx";
import type { Config } from "../config/schema.ts";
import type { StorageRule } from "../policy/rule-schema.ts";
import type { IDbHandle } from "../db/handle.ts";
import { type Language, languages } from "./locale.ts";
import { messages } from "./messages.ts";
import { ServerInfo } from "./server-info.tsx";
import { UploadIsland } from "./upload-island.tsx";

interface Props {
  db: IDbHandle;
  config: Config;
  rules: StorageRule[];
  lang: Language;
  available: boolean;
}
export const LandingPage: FC<Props> = async (
  { db, config, lang, available, rules },
) => {
  const stats = config.landing.showStats ? await db.getStats() : null;
  const t = messages[lang];
  const title = config.landing.title;
  const home = `https://obelisk.ar${lang === "en" ? "" : "/" + lang}`;
  return (
    <html lang={lang}>
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="theme-color" content="#0a0a0a" />
        <title>{title}</title>
        <meta name="description" content={t.intro} />
        <link rel="icon" href="/favicon.ico?v=2" />
        <link
          rel="preload"
          href="/inter-latin.woff2"
          as="font"
          type="font/woff2"
          crossorigin="anonymous"
        />
        <link rel="stylesheet" href="/blossom.css?v=6.5.1" />
        <link rel="stylesheet" href="/signer.css?v=2" />
      </head>
      <body>
        <header>
          <nav class="wrap">
            <a class="brand" href={home}>
              <i class="mark" />Obelisk
            </a>
            <details class="locale">
              <summary aria-label={t.language}>
                <i class="icon globe" />
                {lang.toUpperCase()}
                <i class="icon down" />
              </summary>
              <div>
                {Object.entries(languages).map(([code, label]) => (
                  <a
                    lang={code}
                    aria-current={code === lang ? "page" : undefined}
                    href={`/?lang=${code}`}
                  >
                    {label}
                  </a>
                ))}
              </div>
            </details>
            <a class="button outline" href={`${home}/app`}>
              {t.open}
              <i class="icon arrow" />
            </a>
          </nav>
        </header>
        <main class="wrap">
          <section class="intro">
            <h1>
              {title === "Obelisk Blossom"
                ? (
                  <>
                    Obelisk <em>Blossom</em>
                  </>
                )
                : title}
            </h1>
            <p>{t.intro}</p>
          </section>
          <div class="workspace">
            <UploadIsland config={config} available={available} t={t} />
            <ServerInfo
              config={config}
              rules={rules}
              lang={lang}
              stats={stats}
            />
          </div>
        </main>
        <footer class="wrap">
          {config.operator && <a href={`/admin?lang=${lang}`}>Admin</a>}
          <a href="https://github.com/hzrd149/blossom">
            {t.docs}
            <i class="icon arrow" />
          </a>
          <a href="https://github.com/obelisk-app/blossom-server">
            {t.source}
            <i class="icon arrow" />
          </a>
        </footer>
      </body>
    </html>
  );
};
