import { render } from "@hono/hono/jsx/dom";
import { App } from "./App.tsx";
import { chooseLocale } from "../locale.ts";

const root = document.getElementById("upload-root");
if (root) {
  const d = root.dataset;
  root.replaceChildren();
  render(
    <App
      lang={chooseLocale(document.documentElement.lang)}
      settings={{
        upload: d.upload === "true",
        mirror: d.mirrorEnabled === "true",
        media: d.mediaEnabled === "true",
        optimizeByDefault: d.optimizeByDefault === "true",
        auth: d.requireAuth === "true",
        mediaAuth: d.mediaRequireAuth === "true",
        mirrorAuth: d.mirrorRequireAuth === "true",
        limit: Number(d.limit),
        mediaLimit: Number(d.mediaLimit),
      }}
    />,
    root,
  );
}
